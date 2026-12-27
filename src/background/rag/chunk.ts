export type Chunk = { id: string; source: 'resume' | 'projects'; text: string };

// Keep evidence windows small while preserving nearby lines and project context.
const CHUNK_CHARACTERS = 750;
const CHUNK_OVERLAP = 110;
const MAX_SOURCE_CHARACTERS = 36_000;

export function chunkSource(source: Chunk['source'], input: string): Chunk[] {
  const text = input.slice(0, MAX_SOURCE_CHARACTERS)
    .replace(/\r\n?/g, '\n')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email omitted]')
    .replace(/\+?\d[\d(). \-]{8,}\d/g, (match) =>
      match.replace(/\D/g, '').length >= 10 ? '[phone omitted]' : match)
    .trim();
  const chunks: Chunk[] = [];
  let start = 0;

  while (start < text.length) {
    const limit = Math.min(start + CHUNK_CHARACTERS, text.length);
    let end = limit;
    if (limit < text.length) {
      const boundary = Math.max(text.lastIndexOf('\n', limit), text.lastIndexOf(' ', limit));
      if (boundary > start + CHUNK_CHARACTERS / 2) end = boundary;
    }
    const excerpt = text.slice(start, end).trim();
    if (excerpt) chunks.push({ id: `${source}-${chunks.length + 1}`, source, text: excerpt });
    if (end === text.length) break;
    // Move to a word boundary so overlapping excerpts never start midword.
    const nextSpace = text.indexOf(' ', end - CHUNK_OVERLAP);
    start = nextSpace >= end - CHUNK_OVERLAP && nextSpace < end ? nextSpace + 1 : end;
  }
  return chunks;
}
