import { z } from 'zod';
import {
  FieldSchema, FillResultSchema, ProviderStatusSchema, ProviderUpdateSchema, ResolutionSchema, ResumeFileSchema,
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

export const FillMessage = z.object({ type: z.literal('FILL'), tabId: z.number().int().nonnegative() });
export const FillReply = z.object({ runId: z.string() });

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
