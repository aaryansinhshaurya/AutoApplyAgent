import { db } from '../../lib/db';
import type { LearnMessage } from '../../lib/messages';
import { hashField, matchingIndex, normalizeLabel } from '../../lib/normalize';
import { PROFILE_FIELDS, type ProfileKey } from '../../lib/profile-keys';
import type { CacheEntry, Field, FillResult, Profile, Resolution } from '../../lib/schema';
import { loadProfile } from '../../lib/storage';
import { profileValue, resolveProfileKey } from './rules';
import type { z } from 'zod';

export function traceUrl(url: string): string {
  const parsed = new URL(url);
  return parsed.origin + parsed.pathname;
}

export async function lookupMappings(fields: Field[], profile: Profile) {
  const labeled = fields.filter((field) => !field.occupied && field.type !== 'file' && normalizeLabel(field.label));
  const keys = await Promise.all(labeled.map(hashField));
  const hashes = new Map(labeled.map((field, index) => [field.id, keys[index]]));
  const entries = await db.mappingCache.bulkGet(keys);
  const overrides = new Set(profile.answers.map(({ label }) => normalizeLabel(label)));
  const resolved = new Map<string, Resolution>();
  labeled.forEach((field, index) => {
    const entry = entries[index];
    if (!entry || overrides.has(normalizeLabel(field.label))) return;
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
      if (previous && previous.profileKey !== profileKey) continue;
      if (!previous && source === 'cache') continue;
      await db.mappingCache.put({ hash, label: labels.get(fieldId) ?? '', profileKey, hits: (previous?.hits ?? 0) + 1, updatedAt: now });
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
  const actual = optionIndex < 0 ? [entered] : [choices[optionIndex], field.optionValues?.[optionIndex] ?? ''];
  const matches = PROFILE_FIELDS.flatMap(({ key }) => {
    const profileKey = key as ProfileKey;
    const saved = profileValue(profile, profileKey);
    if (!saved || !actual.some((value) => value.toLowerCase() === saved.toLowerCase())) return [];
    return resolveProfileKey(field, profile, profileKey, 'cache') ? [profileKey] : [];
  });
  if (matches.length !== 1) return;
  const hash = await hashField(field);
  const entry: CacheEntry = { hash, label: field.label, profileKey: matches[0], hits: 0, updatedAt: Date.now() };
  await db.transaction('rw', db.mappingCache, async () => {
    const previous = await db.mappingCache.get(hash);
    await db.mappingCache.put({
      ...entry,
      hits: previous?.profileKey === entry.profileKey ? previous.hits : 0,
    });
  });
}
