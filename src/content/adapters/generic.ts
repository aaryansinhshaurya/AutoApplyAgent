import { extractFields } from '../extract';
import { fillField } from '../fill';
import type { Adapter } from './types';

export const genericAdapter: Adapter = {
  name: 'generic',
  detect: () => true,
  extract: (doc, frameId) => extractFields(doc, frameId, 'generic'),
  fill: fillField,
};
