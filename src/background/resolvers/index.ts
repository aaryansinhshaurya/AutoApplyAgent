import type { Field, Profile, Resolution } from '../../lib/schema';
import { lookupMappings } from './cache';
import { resolveWithEmbeddings } from './embed';
import { resolveWithRules } from './rules';

export async function resolveFields(fields: Field[], profile: Profile) {
  const { hashes, resolved } = await lookupMappings(fields, profile).catch(() => ({
    hashes: new Map<string, string>(),
    resolved: new Map<string, Resolution>(),
  }));
  for (const field of fields) {
    if (resolved.has(field.id)) continue;
    const rule = resolveWithRules(field, profile);
    if (rule) resolved.set(field.id, rule);
  }
  const pending = fields.filter((field) => !resolved.has(field.id));
  for (const embedding of await resolveWithEmbeddings(pending, profile)) {
    resolved.set(embedding.fieldId, embedding);
  }
  const resolutions: Resolution[] = fields.map((field) => resolved.get(field.id) ?? {
    fieldId: field.id, value: null, source: 'unresolved', confidence: 0,
  });
  return { resolutions, hashes };
}
