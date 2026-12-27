import type { Field } from './schema';

export function normalizeLabel(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/(?:^|\s)(?:required|optional)$/, '')
    .trim();
}

export function compactText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

// Prefer an exact match and treat multiple equivalent choices as ambiguous.
export function matchingIndex(options: readonly string[], value: string): number {
  const exact = options.flatMap((option, index) => option === value ? [index] : []);
  if (exact.length) return exact.length === 1 ? exact[0] ?? -1 : -1;

  const normalized = normalizeLabel(value);
  if (!normalized) return -1;
  const similar = options.flatMap((option, index) =>
    normalizeLabel(option) === normalized ? [index] : [],
  );
  return similar.length === 1 ? similar[0] ?? -1 : -1;
}

export function matchingDialingCode(
  labels: readonly string[],
  values: readonly string[],
  code: string,
  country = '',
  countryCode = '',
): number {
  if (!/^\+?[1-9]\d{0,3}$/.test(code)) return -1;
  const digits = code.replace(/^\+/, '');
  const choices = labels.flatMap((label, index) => {
    const value = values[index]?.trim() ?? '';
    return label.trim().replace(/^\+/, '') === digits ||
      value.replace(/^\+/, '') === digits ||
      [...label.matchAll(/\+([1-9]\d{0,3})(?!\d)/g)].some((match) => match[1] === digits)
      ? [index] : [];
  });
  if (choices.length < 2) return choices[0] ?? -1;
  const iso = countryCode.toUpperCase();
  const matchingIso = iso ? choices.filter((index) => values[index]?.toUpperCase() === iso) : [];
  if (matchingIso.length === 1) return matchingIso[0] ?? -1;
  const name = normalizeLabel(country);
  const matchingCountry = name ? choices.filter((index) =>
    ` ${normalizeLabel(labels[index] ?? '')} `.includes(` ${name} `)) : [];
  return matchingCountry.length === 1 ? matchingCountry[0] ?? -1 : -1;
}

export async function digestText(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function hashField(field: Field): Promise<string> {
  return digestText(JSON.stringify([
    normalizeLabel(field.label),
    field.type,
    normalizeLabel(field.section ?? ''),
    field.inputType ?? '',
    field.multiple ?? false,
    (field.options ?? []).map(normalizeLabel).sort(),
  ]));
}
