import { z } from 'zod';
import { PROFILE_FIELDS, type ProfileKey } from './profile-keys';

export const ProfileKeySchema = z.enum(PROFILE_FIELDS.map(({ key }) => key as ProfileKey));
export const ResolutionSourceSchema = z.enum(['cache', 'rules', 'embedding', 'llm', 'unresolved']);
export const EmbeddingVectorSchema = z.array(z.number().finite()).length(384);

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
  phonePart: z.enum(['country-code', 'mobile-country-code', 'national-number']).optional(),
  occupied: z.boolean().default(false),
  multiple: z.boolean().optional(),
});
export type Field = z.infer<typeof FieldSchema>;

export const ResolutionSchema = z.object({
  fieldId: z.string(),
  value: z.union([z.string(), z.array(z.string()), z.null()]),
  source: ResolutionSourceSchema,
  confidence: z.number().min(0).max(1),
  profileKey: ProfileKeySchema.optional(),
  phoneCountry: z.object({ code: z.string(), iso: z.string(), name: z.string() }).optional(),
});
export type Resolution = z.infer<typeof ResolutionSchema>;
// Keep ambiguous matches out of the autofill plan.
export const MIN_FILL_CONFIDENCE = 0.85;

export const FillResultSchema = z.object({
  fieldId: z.string(),
  status: z.enum(['ok', 'failed', 'skipped']),
  reason: z.string().optional(),
  source: ResolutionSourceSchema.optional(),
});
export type FillResult = z.infer<typeof FillResultSchema>;

export const LLMStatsSchema = z.object({
  calls: z.number().int().nonnegative(),
  ms: z.number().nonnegative(),
  retries: z.number().int().nonnegative(),
});
export type LLMStats = z.infer<typeof LLMStatsSchema>;

export const TraceSchema = z.object({
  id: z.string(),
  tabId: z.number().int().nonnegative(),
  url: z.string(),
  adapter: z.string(),
  ts: z.number(),
  fields: z.array(FieldSchema),
  bySource: z.record(ResolutionSchema.shape.source, z.number().int().nonnegative()),
  llm: LLMStatsSchema,
  fillResults: z.array(FillResultSchema),
  errors: z.array(z.string()),
});
export type Trace = z.infer<typeof TraceSchema>;

export const CacheEntrySchema = z.object({
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  label: z.string(),
  profileKey: ProfileKeySchema,
  hits: z.number().int().nonnegative(),
  updatedAt: z.number().nonnegative(),
  learned: z.boolean().optional(),
});
export type CacheEntry = z.infer<typeof CacheEntrySchema>;

// Cap the resume payload sent through Chrome extension messaging.
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const ResumeFileSchema = z.object({
  name: z.string().min(1),
  type: z.string(),
  base64: z.string().min(1).max(Math.ceil(MAX_RESUME_BYTES / 3) * 4),
});
export type ResumeFile = z.infer<typeof ResumeFileSchema>;

export const OutreachChannelSchema = z.enum(['linkedin', 'email']);
export const LinkedInModeSchema = z.enum(['message', 'note']);

// LinkedIn invitation-note limits depend on the account. The DM limit is a drafting preference.
export const LINKEDIN_NOTE_MAX = 200;
export const LINKEDIN_MESSAGE_MAX = 1000;
export const OUTREACH_EMAIL_MAX = 3000;
export const MAX_OUTREACH_FILES = 4; // Plus the optional resume.
export const RESUME_ATTACHMENT_ID = 'profile.resumeFile';

export const RecipientSchema = z.object({
  name: z.string().trim().max(180),
  title: z.string().trim().max(220).optional(),
  company: z.string().trim().max(180).optional(),
  about: z.string().trim().max(1200).optional(),
  profileUrl: z.url().max(500).optional(),
  email: z.email().max(254).optional(),
});
export type Recipient = z.infer<typeof RecipientSchema>;

const RecipientList = z.array(z.string().trim().min(1).max(254)).max(20);
export const DraftSchema = z.object({
  channel: OutreachChannelSchema,
  from: z.string().max(254).optional(),
  to: RecipientList.min(1),
  cc: RecipientList.default([]),
  bcc: RecipientList.default([]),
  subject: z.string().trim().max(160).optional(),
  body: z.string().trim().min(1).max(OUTREACH_EMAIL_MAX),
  attachments: z.array(z.string().min(1)).max(MAX_OUTREACH_FILES + 1).default([]),
});
export type Draft = z.infer<typeof DraftSchema>;

export const OutreachSettingsSchema = z.object({
  goal: z.string().trim().max(450),
  linkedinTemplate: z.string().trim().max(1700),
  emailTemplate: z.string().trim().max(1700),
  signature: z.string().trim().max(240),
  linkedInNoteLimit: z.number().int().min(50).max(300),
  linkedInMessageLimit: z.number().int().min(100).max(OUTREACH_EMAIL_MAX),
  attachResume: z.boolean(),
  files: z.array(z.object({ id: z.string().uuid(), file: ResumeFileSchema })).max(MAX_OUTREACH_FILES),
});
export type OutreachSettings = z.infer<typeof OutreachSettingsSchema>;
export const DEFAULT_OUTREACH_SETTINGS: OutreachSettings = {
  goal: 'Introduce myself and ask about relevant opportunities.',
  linkedinTemplate: '',
  emailTemplate: '',
  signature: '',
  linkedInNoteLimit: LINKEDIN_NOTE_MAX,
  linkedInMessageLimit: LINKEDIN_MESSAGE_MAX,
  attachResume: true,
  files: [],
};

export const OutreachEditorSchema = z.object({
  channel: OutreachChannelSchema,
  linkedInMode: LinkedInModeSchema,
  recipient: RecipientSchema,
  goal: z.string().max(450),
  from: z.string().max(254),
  to: z.string().max(4500),
  cc: z.string().max(4500),
  bcc: z.string().max(4500),
  subject: z.string().max(160),
  body: z.string().max(OUTREACH_EMAIL_MAX),
  attachments: DraftSchema.shape.attachments,
});
export type OutreachEditor = z.infer<typeof OutreachEditorSchema>;

// Defaults are eligible for free-tier use with a free-tier account.
export const DEFAULT_MODELS = {
  gemini: 'gemini-3.1-flash-lite',
  ollama: 'qwen3:4b',
  groq: 'openai/gpt-oss-20b',
  openrouter: 'openrouter/free',
  nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  cloudflare: '@cf/ibm-granite/granite-4.0-h-micro',
} as const;
export const PROVIDER_ORDER = ['gemini', 'ollama', 'groq', 'openrouter', 'nvidia', 'cloudflare'] as const;
export type ProviderId = (typeof PROVIDER_ORDER)[number];
export type CloudProviderId = Exclude<ProviderId, 'ollama'>;
export const PROVIDER_LABELS: Record<ProviderId, string> = {
  gemini: 'Gemini',
  ollama: 'Ollama',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  nvidia: 'NVIDIA NIM',
  cloudflare: 'Cloudflare Workers AI',
};

const ModelName = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/);
const ApiKey = z.string().trim().min(1).max(512).regex(/^[!-~]+$/);
export const OpenRouterModelSchema = ModelName.refine(
  (model) => model === DEFAULT_MODELS.openrouter || model.endsWith(':free'),
  'Use openrouter/free or a model ID ending in :free.',
);

const LocalProviderSchema = z.object({ enabled: z.boolean(), model: ModelName });
const CloudProviderSchema = LocalProviderSchema.extend({ apiKey: ApiKey.optional() });
const OpenRouterProviderSchema = CloudProviderSchema.extend({ model: OpenRouterModelSchema });
const CloudflareProviderSchema = CloudProviderSchema.extend({
  model: z.string().trim().max(128).regex(/^@cf\/[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/),
  accountId: z.string().trim().regex(/^(?:[a-fA-F0-9]{32})?$/),
});

export const ProviderSettingsSchema = z.object({
  gemini: CloudProviderSchema,
  ollama: LocalProviderSchema,
  groq: CloudProviderSchema,
  // Older settings contain only Gemini, Ollama, and Groq.
  openrouter: OpenRouterProviderSchema.default({ enabled: false, model: DEFAULT_MODELS.openrouter }),
  nvidia: CloudProviderSchema.default({ enabled: false, model: DEFAULT_MODELS.nvidia }),
  cloudflare: CloudflareProviderSchema.default({ enabled: false, model: DEFAULT_MODELS.cloudflare, accountId: '' }),
});
export type ProviderSettings = z.infer<typeof ProviderSettingsSchema>;
export const DEFAULT_PROVIDER_SETTINGS: ProviderSettings = {
  gemini: { enabled: true, model: DEFAULT_MODELS.gemini },
  ollama: { enabled: false, model: DEFAULT_MODELS.ollama },
  groq: { enabled: false, model: DEFAULT_MODELS.groq },
  openrouter: { enabled: false, model: DEFAULT_MODELS.openrouter },
  nvidia: { enabled: false, model: DEFAULT_MODELS.nvidia },
  cloudflare: { enabled: false, model: DEFAULT_MODELS.cloudflare, accountId: '' },
};

// Blank or omitted input keeps the current key. An explicit null removes it.
const CloudUpdateSchema = CloudProviderSchema.extend({ apiKey: ApiKey.nullable().optional() });
export const ProviderUpdateSchema = ProviderSettingsSchema.extend({
  gemini: CloudUpdateSchema,
  groq: CloudUpdateSchema,
  openrouter: OpenRouterProviderSchema.extend({ apiKey: ApiKey.nullable().optional() }),
  nvidia: CloudUpdateSchema,
  cloudflare: CloudflareProviderSchema.extend({ apiKey: ApiKey.nullable().optional() }),
});
export type ProviderUpdate = z.infer<typeof ProviderUpdateSchema>;

const CloudStatusSchema = CloudProviderSchema.omit({ apiKey: true }).extend({ hasKey: z.boolean() });
export const ProviderStatusSchema = ProviderSettingsSchema.extend({
  gemini: CloudStatusSchema,
  groq: CloudStatusSchema,
  openrouter: OpenRouterProviderSchema.omit({ apiKey: true }).extend({ hasKey: z.boolean() }),
  nvidia: CloudStatusSchema,
  cloudflare: CloudflareProviderSchema.omit({ apiKey: true }).extend({ hasKey: z.boolean() }),
});
export type ProviderStatus = z.infer<typeof ProviderStatusSchema>;

const MonthValue = z.string().regex(/^(?:\d{4}-(?:0[1-9]|1[0-2]))?$/);
const HistoryDates = {
  start: MonthValue,
  end: MonthValue,
};
export const EducationSchema = z.object({
  id: z.uuid(),
  college: z.string().trim(),
  course: z.string().trim(),
  degree: z.string().trim(),
  specialization: z.string().trim(),
  location: z.string().trim(),
  ...HistoryDates,
});
export const WorkRoleSchema = z.object({
  id: z.uuid(),
  title: z.string().trim(),
  employer: z.string().trim(),
  employmentType: z.string().trim(),
  location: z.string().trim(),
  salary: z.string().trim(),
  description: z.string().trim(),
  current: z.boolean(),
  ...HistoryDates,
});
export const ProfileResumeSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  url: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]),
  text: z.string(),
  file: ResumeFileSchema.optional(),
});
export const WorkModeSchema = z.enum(['Remote', 'Hybrid', 'On-site']);
export type Education = z.infer<typeof EducationSchema>;
export type WorkRole = z.infer<typeof WorkRoleSchema>;
export type ProfileResume = z.infer<typeof ProfileResumeSchema>;

export const ProfileSchema = z.object({
  details: z.partialRecord(ProfileKeySchema, z.string().trim()),
  answers: z.array(z.object({ label: z.string().trim().min(1), answer: z.string().trim().min(1) })),
  resumeText: z.string().default(''),
  projectsText: z.string().default(''),
  resumeFile: ResumeFileSchema.optional(),
  education: z.array(EducationSchema).default([]),
  workHistory: z.array(WorkRoleSchema).default([]),
  resumes: z.array(ProfileResumeSchema).default([]),
  defaultResumeId: z.uuid().optional(),
  workModes: z.array(WorkModeSchema).optional(),
  relocation: z.enum(['anywhere', 'cities', 'no']).optional(),
  relocationCities: z.string().trim().default(''),
});
export type Profile = z.infer<typeof ProfileSchema>;
export const EMPTY_PROFILE = ProfileSchema.parse({ details: {}, answers: [] });
