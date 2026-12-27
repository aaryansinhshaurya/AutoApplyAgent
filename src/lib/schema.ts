import { z } from 'zod';
import { PROFILE_FIELDS, type ProfileKey } from './profile-keys';

export const FieldSchema = z.object({
  id: z.string(),
  frameId: z.number().int().nonnegative(),
  adapter: z.string(),
  label: z.string(),
  type: z.enum(['text', 'select', 'radio', 'checkbox', 'file', 'textarea', 'custom-select']),
  options: z.array(z.string()).optional(),
  required: z.boolean(),
  section: z.string().optional(),
  maxLength: z.number().int().nonnegative().optional(),
  autocomplete: z.string().optional(),
  inputType: z.string().optional(),
  optionValues: z.array(z.string()).optional(),
  occupied: z.boolean().default(false),
  multiple: z.boolean().optional(),
});
export type Field = z.infer<typeof FieldSchema>;

export const ResolutionSchema = z.object({
  fieldId: z.string(),
  value: z.union([z.string(), z.array(z.string()), z.null()]),
  source: z.enum(['cache', 'rules', 'embedding', 'llm', 'unresolved']),
  confidence: z.number().min(0).max(1),
});
export type Resolution = z.infer<typeof ResolutionSchema>;
// Resolvers below this confidence are displayed for review without changing the field.
export const MIN_FILL_CONFIDENCE = 0.85;

export const FillResultSchema = z.object({
  fieldId: z.string(),
  status: z.enum(['ok', 'failed', 'skipped']),
  reason: z.string().optional(),
});
export type FillResult = z.infer<typeof FillResultSchema>;

export const TraceSchema = z.object({
  id: z.string(),
  url: z.string(),
  adapter: z.string(),
  ts: z.number(),
  fields: z.array(FieldSchema),
  bySource: z.record(ResolutionSchema.shape.source, z.number().int().nonnegative()),
  llm: z.object({
    calls: z.number().int().nonnegative(),
    ms: z.number().nonnegative(),
    retries: z.number().int().nonnegative(),
  }),
  fillResults: z.array(FillResultSchema),
  errors: z.array(z.string()),
});
export type Trace = z.infer<typeof TraceSchema>;

// Cap the resume payload sent through Chrome extension messaging.
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const ResumeFileSchema = z.object({
  name: z.string().min(1),
  type: z.string(),
  base64: z.string().min(1).max(Math.ceil(MAX_RESUME_BYTES / 3) * 4),
});
export type ResumeFile = z.infer<typeof ResumeFileSchema>;

export const ProfileSchema = z.object({
  details: z.partialRecord(z.enum(PROFILE_FIELDS.map(({ key }) => key as ProfileKey)), z.string().trim()),
  answers: z.array(z.object({ label: z.string().trim().min(1), answer: z.string().trim().min(1) })),
  resumeText: z.string(),
  resumeFile: ResumeFileSchema.optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;
export const EMPTY_PROFILE: Profile = { details: {}, answers: [], resumeText: '' };
