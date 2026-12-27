import type { Field, Profile, Resolution } from '../../lib/schema';
import { resolveWithRules } from './rules';

export function resolveFields(fields: Field[], profile: Profile): Resolution[] {
  return fields.map((field) => resolveWithRules(field, profile) ?? {
    fieldId: field.id,
    value: null,
    source: 'unresolved',
    confidence: 0,
  });
}
