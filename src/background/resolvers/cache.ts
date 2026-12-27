import { db } from '../../lib/db';
import type { LearnMessage } from '../../lib/messages';
import { hashField, matchingIndex, normalizeLabel } from '../../lib/normalize';
import { PROFILE_FIELDS, type ProfileKey } from '../../lib/profile-keys';
import type { CacheEntry, Field, FillResult, Profile, Resolution } from '../../lib/schema';
import { loadProfile } from '../../lib/storage';
import { profileValue, resolveProfileKey, resolveWithRules } from './rules';
import type { z } from 'zod';

export function traceUrl(url: string): string {
  const parsed = new URL(url);
  return parsed.origin + parsed.pathname;
}

export async function lookupMappings(fields: Field[], profile: Profile) {
  const labeled = fields.filter((field) => !field.occupied && field.type !== 'file' && normalizeLabel(field.label));
  const hashes = new Map(await Promise.all(labeled.map(async (field) => [field.id, await hashField(field)] as const)));
  const entries = await db.mappingCache.bulkGet([...hashes.values()]);
  const overrides = new Set(profile.answers.map(({ label }) => normalizeLabel(label)));
  const resolved = new Map<string, Resolution>();
  labeled.forEach((field, index) => {
    const entry = entries[index];
    if (!entry || overrides.has(normalizeLabel(field.label))) return;
    const exact = entry.learned ? undefined : resolveWithRules(field, profile)?.profileKey;
    if (exact && exact !== entry.profileKey) return;
    const match = resolveProfileKey(field, profile, entry.profileKey, 'cache');
    if (match) resolved.set(field.id, match);
  });
  return { hashes, resolved };
}

export async function rememberSuccessfulMappings(
  hashes: Map<string, string>,
  fields: Field[],
  resolutions: Resolution[],
  results: FillResult[],
): Promise<void> {
  const filled = new Set(results.filter(({ status }) => status === 'ok').map(({ fieldId }) => fieldId));
  const labels = new Map(fields.map(({ id, label }) => [id, label]));
  const mappings = resolutions.flatMap(({ fieldId, profileKey, source }): Array<{
    fieldId: string; hash: string; profileKey: ProfileKey; source: Resolution['source'];
  }> => {
    const hash = hashes.get(fieldId);
    return hash && profileKey && filled.has(fieldId) ? [{ fieldId, hash, profileKey, source }] : [];
  });
  if (!mappings.length) return;

  await db.transaction('rw', db.mappingCache, async () => {
    const now = Date.now();
    for (const { fieldId, hash, profileKey, source } of mappings) {
      const previous = await db.mappingCache.get(hash);
      if (previous && previous.profileKey !== profileKey && (previous.learned || source !== 'rules')) continue;
      if (!previous && source === 'cache') continue;
      const unchanged = previous?.profileKey === profileKey;
      await db.mappingCache.put({
        hash,
        label: labels.get(fieldId) ?? '',
        profileKey,
        hits: (unchanged ? previous.hits : 0) + 1,
        updatedAt: now,
        learned: unchanged ? previous.learned : undefined,
      });
    }
  });
}

export async function learnCorrection(
  message: z.infer<typeof LearnMessage>,
  sender: chrome.runtime.MessageSender,
): Promise<void> {
  const trace = await db.traces.get(message.runId);
  if (!trace || sender.tab?.id !== trace.tabId || !sender.tab.url ||
      traceUrl(sender.tab.url) !== trace.url) return;
  const field = trace.fields.find(({ id }) => id === message.fieldId);
  if (!field || field.frameId !== sender.frameId || field.type === 'file' ||
      !trace.fillResults.some(({ fieldId, status }) => fieldId === field.id && status === 'ok')) return;

  const profile = await loadProfile();
  const entered = message.value.trim();
  const choices = field.options ?? [];
  const optionIndex = matchingIndex(choices, entered);
  const optionLabel = choices[optionIndex];
  const actual = optionLabel === undefined ? [entered] : [optionLabel, field.optionValues?.[optionIndex] ?? ''];
  const findMatches = (value: (key: ProfileKey) => string | undefined) => PROFILE_FIELDS.flatMap(({ key }) => {
    const saved = value(key);
    if (!saved || !actual.some((value) => value.toLowerCase() === saved.toLowerCase())) return [];
    return resolveProfileKey(field, profile, key, 'cache') ? [key] : [];
  });
  const directMatches = findMatches((key) => profile.details[key]);
  const matches = directMatches.length ? directMatches : findMatches((key) => profileValue(profile, key));
  const [profileKey] = matches;
  if (matches.length !== 1 || !profileKey) return;
  const hash = await hashField(field);
  const entry: CacheEntry = { hash, label: field.label, profileKey, hits: 0, updatedAt: Date.now(), learned: true };
  await db.transaction('rw', db.mappingCache, async () => {
    const previous = await db.mappingCache.get(hash);
    await db.mappingCache.put({
      ...entry,
      hits: previous?.profileKey === entry.profileKey ? previous.hits : 0,
    });
  });
}
