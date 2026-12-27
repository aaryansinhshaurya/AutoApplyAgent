import { z } from 'zod';
import {
  CacheEntrySchema, EmbeddingVectorSchema, FieldSchema, FillResultSchema, ProviderStatusSchema,
  ProviderUpdateSchema, ResolutionSchema, ResumeFileSchema, TraceSchema, DraftSchema, LinkedInModeSchema,
  MAX_OUTREACH_FILES, OutreachEditorSchema, RecipientSchema,
} from './schema';

export const ExtractMessage = z.object({
  type: z.literal('EXTRACT'),
  runId: z.string(),
  frameId: z.number().int().nonnegative(),
});
export const ExtractReply = z.array(FieldSchema);

// Limit job descriptions passed from page scripts to the model pipeline.
export const MAX_JOB_DESCRIPTION_LENGTH = 3000;
export const ContextMessage = z.object({ type: z.literal('EXTRACT_CONTEXT'), runId: z.string() });
export const ContextReply = z.string().max(MAX_JOB_DESCRIPTION_LENGTH);

export const ApplyPlanMessage = z.object({
  type: z.literal('APPLY_PLAN'),
  runId: z.string(),
  resolutions: z.array(ResolutionSchema),
  resume: ResumeFileSchema.optional(),
});
export const ApplyPlanReply = z.array(FillResultSchema);
export const ContentMessage = z.discriminatedUnion('type', [ExtractMessage, ContextMessage, ApplyPlanMessage]);

export const FillMessage = z.object({
  type: z.literal('FILL'), tabId: z.number().int().nonnegative(), resumeId: z.uuid().optional(),
});
export const FillReply = z.object({ runId: z.string() });

export const MAX_EMBED_BATCH = 96;
export const EmbedMessage = z.object({
  type: z.literal('EMBED'),
  texts: z.array(z.string().min(1).max(1600)).min(1).max(MAX_EMBED_BATCH),
});
export const EmbedReply = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), vectors: z.array(EmbeddingVectorSchema).max(MAX_EMBED_BATCH) }),
  z.object({ ok: z.literal(false) }),
]);

// Send the correction only to the worker to compare with saved profile values.
// Mapping records contain a profile key. They never contain the correction text.
export const LearnMessage = z.object({
  type: z.literal('LEARN'),
  runId: z.string().uuid(),
  fieldId: z.string(),
  value: z.string().min(1).max(512),
});

export const HistoryMessage = z.object({ type: z.enum(['GET_RUNS', 'GET_CACHE', 'CLEAR_CACHE']) });
export const RunsReply = z.object({ runs: z.array(TraceSchema) });
export const CacheReply = z.object({ entries: z.array(CacheEntrySchema) });

export const ProviderMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('GET_PROVIDERS') }),
  z.object({ type: z.literal('SAVE_PROVIDERS'), settings: ProviderUpdateSchema }),
]);
export const ProviderReply = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), settings: ProviderStatusSchema }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

export const ProgressMessage = z.object({
  type: z.literal('PROGRESS'),
  tabId: z.number().int().nonnegative(),
  runId: z.string(),
  stage: z.enum(['extract', 'resolve', 'generate', 'fill', 'done', 'error']),
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  needsReview: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  aiDrafts: z.number().int().nonnegative().optional(),
  notice: z.string().optional(),
  error: z.string().optional(),
});
export type Progress = z.infer<typeof ProgressMessage>;

const OutreachTabId = z.number().int().nonnegative();

export const OutreachRequest = z.discriminatedUnion('type', [
  z.object({ type: z.literal('OUTREACH_READ'), tabId: OutreachTabId }),
  z.object({ type: z.literal('OUTREACH_GENERATE'), tabId: OutreachTabId, editor: OutreachEditorSchema }),
  z.object({ type: z.literal('OUTREACH_INSERT'), tabId: OutreachTabId, editor: OutreachEditorSchema }),
]);

export const OutreachContextSchema = z.object({
  recipient: RecipientSchema.optional(),
  from: z.string().max(254).optional(),
});

export const OutreachReply = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('error'), message: z.string() }),
  z.object({ kind: z.literal('context'), context: OutreachContextSchema }),
  z.object({ kind: z.literal('draft'), editor: OutreachEditorSchema }),
  z.object({ kind: z.literal('inserted'), message: z.string(), from: z.string().optional() }),
]);
export type OutreachResult = z.infer<typeof OutreachReply>;

export const PageOutreachRequest = z.discriminatedUnion('type', [
  z.object({ type: z.literal('READ_OUTREACH_PAGE') }),
  z.object({
    type: z.literal('INSERT_OUTREACH_DRAFT'),
    draft: DraftSchema,
    recipient: RecipientSchema,
    linkedInMode: LinkedInModeSchema,
    files: z.array(ResumeFileSchema).max(MAX_OUTREACH_FILES + 1),
  }),
]);
