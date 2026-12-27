import { genericAdapter } from './generic';
import type { Adapter } from './types';

// Specialized adapters can precede the generic fallback.
const adapters: readonly Adapter[] = [genericAdapter];

export function detectAdapter(doc: Document): Adapter {
  return adapters.find((adapter) => adapter.detect(doc)) ?? genericAdapter;
}
