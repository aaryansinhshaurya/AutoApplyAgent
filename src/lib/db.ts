import Dexie, { type EntityTable } from 'dexie';
import type { CacheEntry, Trace } from './schema';

export type EvidenceChunk = {
  id: string;
  text: string;
  source: 'resume' | 'projects';
  embedding: number[];
};

// Created in the background worker. Page-injected scripts only use runtime messages.
export const db = new Dexie('autoapplyagent') as Dexie & {
  chunks: EntityTable<EvidenceChunk, 'id'>;
  mappingCache: EntityTable<CacheEntry, 'hash'>;
  traces: EntityTable<Trace, 'id'>;
};

db.version(1).stores({
  chunks: 'id, source',
  mappingCache: 'hash, updatedAt',
  traces: 'id, ts',
});

const MAX_TRACES = 200;

export async function writeTrace(trace: Trace): Promise<void> {
  await db.transaction('rw', db.traces, async () => {
    await db.traces.put(trace);
    const expired = await db.traces.orderBy('ts').reverse().offset(MAX_TRACES).primaryKeys();
    await db.traces.bulkDelete(expired);
  });
}
