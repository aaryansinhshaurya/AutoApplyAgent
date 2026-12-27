import { matchingIndex, normalizeLabel } from '../../lib/normalize';
import { PROFILE_FIELDS, type ProfileKey } from '../../lib/profile-keys';
import type { Field, Profile, Resolution } from '../../lib/schema';

const RULE_CONFIDENCE = 1;
const RESUME_LABEL = /^(?:(?:upload|attach) (?:your )?)?(?:resume|cv|curriculum vitae)(?: (?:cv|resume|file|upload|attachment))*$/;

const profilesByLabel = new Map(
  PROFILE_FIELDS.flatMap(({ key, label, aliases }) =>
    [label, ...aliases].map((alias) => [normalizeLabel(alias), key as ProfileKey] as const)),
);
const profilesByAutocomplete = new Map(
  PROFILE_FIELDS.flatMap(({ key, autocomplete }) =>
    (autocomplete ?? []).map((token) => [token, key as ProfileKey] as const)),
);

function keyFor(field: Field, label: string): ProfileKey | undefined {
  const tokens = field.autocomplete?.toLowerCase().split(/\s+/) ?? [];
  if (tokens.some((token) => ['username', 'current-password', 'new-password', 'one-time-code'].includes(token))) {
    return;
  }

  // Specific visible labels such as LinkedIn take precedence over generic autocomplete=url.
  const labelKey = profilesByLabel.get(label);
  if (labelKey) return labelKey;
  for (const token of tokens) {
    const key = profilesByAutocomplete.get(token);
    if (key) return key;
  }
}

function profileValue(profile: Profile, key: ProfileKey): string {
  const saved = profile.details[key];
  if (saved) return saved;
  if (key === 'fullName' && profile.details.firstName && profile.details.lastName) {
    return [profile.details.firstName, profile.details.middleName, profile.details.lastName].filter(Boolean).join(' ');
  }
  return '';
}

function compatible(field: Field, answer: string): boolean {
  if ((field.type === 'text' || field.type === 'textarea') &&
      field.maxLength !== undefined && answer.length > field.maxLength) return false;
  if (field.type === 'checkbox' && !field.options?.length) {
    return /^(?:yes|no|true|false|on|off|checked|unchecked|0|1)$/.test(normalizeLabel(answer));
  }
  if (!field.options?.length) return field.type !== 'radio' && field.type !== 'select';
  return matchingIndex(field.options, answer) >= 0 ||
    matchingIndex(field.optionValues ?? [], answer) >= 0;
}

export function resolveWithRules(field: Field, profile: Profile): Resolution | undefined {
  if (field.occupied) return;
  const label = normalizeLabel(field.label);
  if (field.type === 'file') {
    if (!profile.resumeFile || !RESUME_LABEL.test(label)) return;
    return { fieldId: field.id, value: profile.resumeFile.name, source: 'rules', confidence: RULE_CONFIDENCE };
  }

  const matchingAnswers = label ? profile.answers.filter((entry) => normalizeLabel(entry.label) === label) : [];
  if (matchingAnswers.length > 1) return;

  const key = keyFor(field, label);
  const answer = matchingAnswers[0]?.answer ?? (key ? profileValue(profile, key) : '');
  if (!answer || !compatible(field, answer)) return;
  return { fieldId: field.id, value: answer, source: 'rules', confidence: RULE_CONFIDENCE };
}
