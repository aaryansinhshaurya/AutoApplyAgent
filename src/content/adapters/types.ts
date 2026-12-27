import type { FillResult, Resolution, ResumeFile } from '../../lib/schema';
import type { FieldTarget } from '../extract';

export interface Adapter {
  readonly name: string;
  detect(doc: Document): boolean;
  extract(doc: Document, frameId: number): FieldTarget[];
  fill(target: FieldTarget, value: Resolution['value'], resume?: ResumeFile): Promise<FillResult>;
}
