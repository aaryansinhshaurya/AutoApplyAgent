import { z } from 'zod';
import { FieldSchema, FillResultSchema, ResolutionSchema, ResumeFileSchema } from './schema';

export const ExtractMessage = z.object({
  type: z.literal('EXTRACT'),
  runId: z.string(),
  frameId: z.number().int().nonnegative(),
});
export const ExtractReply = z.array(FieldSchema);

export const ApplyPlanMessage = z.object({
  type: z.literal('APPLY_PLAN'),
  runId: z.string(),
  resolutions: z.array(ResolutionSchema),
  resume: ResumeFileSchema.optional(),
});
export const ApplyPlanReply = z.array(FillResultSchema);
export const ContentMessage = z.discriminatedUnion('type', [ExtractMessage, ApplyPlanMessage]);

export const FillMessage = z.object({ type: z.literal('FILL'), tabId: z.number().int().nonnegative() });
export const FillReply = z.object({ runId: z.string() });

export const ProgressMessage = z.object({
  type: z.literal('PROGRESS'),
  tabId: z.number().int().nonnegative(),
  runId: z.string(),
  stage: z.enum(['extract', 'resolve', 'fill', 'done', 'error']),
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  needsReview: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  error: z.string().optional(),
});
export type Progress = z.infer<typeof ProgressMessage>;
