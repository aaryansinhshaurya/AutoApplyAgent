import { db, type EvidenceChunk } from '../../lib/db';
import { digestText, normalizeLabel } from '../../lib/normalize';
import { cosineForNormalized, embedTexts } from '../resolvers/embed';
import type { Chunk } from './chunk';

const TOP_K = 3;
const MIN_SIMILARITY = 0.06;
const MIN_SEMANTIC_SIMILARITY = 0.29;
// Include a model version in the cache key so an upgrade never mixes vector spaces.
const EMBEDDING_VERSION = 'minilm-l6-v2-q8-751bff3';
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

function lexicalRetriever(chunks: Chunk[]) {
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

export async function createRetriever(chunks: Chunk[], questions: string[], jobDescription: string) {
  const fallback = lexicalRetriever(chunks);
  if (!chunks.length || !questions.length) return (question: string) => fallback(question, jobDescription);

  const persisted = await Promise.all(chunks.map(async (chunk) => ({
    chunk,
    key: await digestText([EMBEDDING_VERSION, chunk.source, chunk.text].join('\n')),
  })));
  const saved = await db.chunks.bulkGet(persisted.map(({ key }) => key)).catch(() => []);
  const storedVectors = new Map(saved.flatMap((record) => record ? [[record.id, record.embedding] as const] : []));
  const missing = persisted.filter(({ key }) => !storedVectors.has(key));
  const job = jobDescription.slice(0, 900).trim();
  const fresh = await embedTexts([...questions.map((question) => question.trim()), job, ...missing.map(({ chunk }) => chunk.text)]);

  const writes: EvidenceChunk[] = missing.flatMap(({ key, chunk }) => {
    const embedding = fresh.get(chunk.text);
    return embedding ? [{ ...chunk, id: key, embedding }] : [];
  });
  const keep = new Set(persisted.map(({ key }) => key));
  await db.transaction('rw', db.chunks, async () => {
    const obsolete = (await db.chunks.toCollection().primaryKeys()).filter((key) => !keep.has(key));
    if (obsolete.length) await db.chunks.bulkDelete(obsolete);
    if (writes.length) await db.chunks.bulkPut(writes);
  }).catch(() => {});

  const evidence = persisted.flatMap(({ key, chunk }) => {
    const vector = storedVectors.get(key) ?? fresh.get(chunk.text);
    return vector ? [{ chunk, vector }] : [];
  });
  const jobVector = fresh.get(job);
  return (question: string): Chunk[] => {
    const query = fresh.get(question.trim());
    if (!query) return fallback(question, jobDescription);
    const matches = evidence
      .map(({ chunk, vector }) => ({
        chunk,
        score: cosineForNormalized(query, vector) + (jobVector ? 0.25 * cosineForNormalized(jobVector, vector) : 0),
      }))
      .filter(({ score }) => score >= MIN_SEMANTIC_SIMILARITY)
      .sort((left, right) => right.score - left.score)
      .slice(0, TOP_K)
      .map(({ chunk }) => chunk);
    return matches.length ? matches : fallback(question, jobDescription);
  };
}
