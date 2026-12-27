import { ashbyAdapter } from './ashby';
import { genericAdapter } from './generic';
import { greenhouseAdapter } from './greenhouse';
import { leverAdapter } from './lever';
import type { Adapter } from './types';
import { workdayAdapter } from './workday';

// Specialized adapters can precede the generic fallback.
const adapters: readonly Adapter[] = [greenhouseAdapter, leverAdapter, ashbyAdapter, workdayAdapter, genericAdapter];

export function detectAdapter(doc: Document): Adapter {
  return adapters.find((adapter) => adapter.detect(doc)) ?? genericAdapter;
}
