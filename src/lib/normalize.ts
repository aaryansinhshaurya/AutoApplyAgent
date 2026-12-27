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
  if (exact.length) return exact.length === 1 ? exact[0] : -1;

  const normalized = normalizeLabel(value);
  if (!normalized) return -1;
  const similar = options.flatMap((option, index) =>
    normalizeLabel(option) === normalized ? [index] : [],
  );
  return similar.length === 1 ? similar[0] : -1;
}
