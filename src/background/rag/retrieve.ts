import { normalizeLabel } from '../../lib/normalize';
import type { Chunk } from './chunk';

// Track 2 uses local term-frequency vectors. Model-based embeddings are added in Track 3.
const TOP_K = 3;
const MIN_SIMILARITY = 0.06;
const COMMON_WORDS = new Set(
  'a an and are as at be by can could did do does for from have how i in is it me of on or our please provide that the their this to was we were what when where which who why will with would you your'.split(' '),
);
type Vector = { weights: Map<string, number>; magnitude: number };

function vector(text: string): Vector {
  const weights = new Map<string, number>();
  for (const term of normalizeLabel(text).split(' ')) {
    if (term.length > 1 && !COMMON_WORDS.has(term)) weights.set(term, (weights.get(term) ?? 0) + 1);
  }
  return { weights, magnitude: Math.hypot(...weights.values()) };
}

function similarity(query: Vector, candidate: Vector): number {
  if (!query.magnitude || !candidate.magnitude) return 0;
  let dot = 0;
  for (const [term, weight] of query.weights) dot += weight * (candidate.weights.get(term) ?? 0);
  return dot / (query.magnitude * candidate.magnitude);
}

export function createRetriever(chunks: Chunk[]) {
  const index = chunks.map((chunk) => ({ chunk, terms: vector(chunk.text) }));
  return (question: string, jobDescription = ''): Chunk[] => {
    const query = vector(question);
    const job = vector(jobDescription);
    return index
      .map(({ chunk, terms }) => ({
        chunk,
        score: similarity(query, terms) + 0.35 * similarity(job, terms),
      }))
      .filter(({ score }) => score >= MIN_SIMILARITY)
      .sort((left, right) => right.score - left.score)
      .slice(0, TOP_K)
      .map(({ chunk }) => chunk);
  };
}
