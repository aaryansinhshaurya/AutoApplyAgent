import { EmbedMessage, EmbedReply, MAX_EMBED_BATCH } from '../../lib/messages';
import { normalizeLabel } from '../../lib/normalize';
import { PROFILE_FIELDS } from '../../lib/profile-keys';
import { MIN_FILL_CONFIDENCE, type Field, type Profile, type Resolution } from '../../lib/schema';
import { isManualProfileField, profileValue, resolveProfileKey } from './rules';

const OFFSCREEN_PAGE = 'offscreen.html';
// A slow first download can warm in the background while this run proceeds to the LLM.
const EMBEDDING_DEADLINE_MS = 4500;
const MIN_FIELD_SIMILARITY = 0.87;
const MIN_KEY_MARGIN = 0.06;
const MAX_ALIASES_PER_KEY = 4;
const MAX_EMBEDDED_LABEL_LENGTH = 90;
const MANUAL_OR_LONG_FORM = /\b(?:consent|signature|certif\w*|password|passport|captcha|social security|salary|sponsor\w*|visa|authori[sz]\w*|notice period|gender|disabilit\w*)\b/i;

async function ensureOffscreenDocument(): Promise<void> {
  await navigator.locks.request('autoapply:offscreen', async () => {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_PAGE)],
    });
    if (contexts.length) return;
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_PAGE,
      reasons: ['WORKERS'] as Parameters<typeof chrome.offscreen.createDocument>[0]['reasons'],
      justification: 'Run local MiniLM inference in an isolated Web Worker for form matching and resume retrieval.',
    });
  });
}

export function cosineForNormalized(left: number[], right: number[]): number {
  return left.reduce((sum, component, index) => sum + component * (right[index] ?? 0), 0);
}

export async function embedTexts(texts: string[]): Promise<Map<string, number[]>> {
  const unique = [...new Set(texts.map((text) => text.slice(0, 1600).trim()).filter(Boolean))];
  const vectors = new Map<string, number[]>();
  if (!unique.length) return vectors;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  try {
    await Promise.race([
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          expired = true;
          resolve();
        }, EMBEDDING_DEADLINE_MS);
      }),
      (async () => {
        await ensureOffscreenDocument();
        for (let index = 0; index < unique.length && !expired; index += MAX_EMBED_BATCH) {
          const batch = unique.slice(index, index + MAX_EMBED_BATCH);
          const message = EmbedMessage.parse({ type: 'EMBED', texts: batch });
          const response = EmbedReply.safeParse(await chrome.runtime.sendMessage(message));
          if (expired || !response.success || !response.data.ok || response.data.vectors.length !== batch.length) break;
          const result = response.data.vectors;
          batch.forEach((text, offset) => {
            const vector = result[offset];
            if (vector) vectors.set(text, vector);
          });
        }
      })(),
    ]);
  } catch {
    // Model download failures or unsupported hardware leave this stage empty.
  } finally {
    clearTimeout(timer);
  }
  return vectors;
}

export async function resolveWithEmbeddings(fields: Field[], profile: Profile): Promise<Resolution[]> {
  const candidates = fields.filter((field) => !field.occupied &&
    (field.type === 'text' || field.type === 'select' || field.type === 'custom-select') &&
    field.label.length > 0 && field.label.length <= MAX_EMBEDDED_LABEL_LENGTH &&
    !field.label.includes('?') && !/^(?:why|what|how|tell|describe|explain)\b/i.test(field.label) &&
    !MANUAL_OR_LONG_FORM.test(normalizeLabel(field.label)) && !isManualProfileField(field));
  const keys = PROFILE_FIELDS.flatMap((definition) => {
    const { key } = definition;
    if (definition.manualOnly || definition.exactOnly || !profileValue(profile, key)) return [];
    const terms = [definition.label, ...definition.aliases].slice(0, MAX_ALIASES_PER_KEY).map(normalizeLabel);
    return [{ key, terms }];
  });
  if (!candidates.length || !keys.length) return [];
  const vectors = await embedTexts([...candidates.map((field) => normalizeLabel(field.label)), ...keys.flatMap(({ terms }) => terms)]);

  return candidates.flatMap((field): Resolution[] => {
    const query = vectors.get(normalizeLabel(field.label));
    if (!query) return [];
    const ranking = keys
      .map(({ key, terms }) => ({
        key,
        score: Math.max(-1, ...terms.flatMap((term) => {
          const vector = vectors.get(term);
          return vector ? [cosineForNormalized(query, vector)] : [];
        })),
      }))
      .sort((left, right) => right.score - left.score);
    const [best, runnerUp] = ranking;
    if (!best || best.score < Math.max(MIN_FIELD_SIMILARITY, MIN_FILL_CONFIDENCE) ||
        (runnerUp && best.score - runnerUp.score < MIN_KEY_MARGIN)) return [];
    const resolution = resolveProfileKey(field, profile, best.key, 'embedding', Math.min(1, best.score));
    return resolution ? [resolution] : [];
  });
}
