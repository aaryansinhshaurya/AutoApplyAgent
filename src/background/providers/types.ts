import { z } from 'zod';
import type { ProviderId, ProviderSettings, ProviderStatus, ProviderUpdate } from '../../lib/schema';
import { DEFAULT_PROVIDER_SETTINGS, ProviderSettingsSchema } from '../../lib/schema';

export interface LLMProvider {
  readonly id: ProviderId;
  complete<T>(prompt: string, schema: z.ZodType<T>): Promise<T>;
}

export class ProviderError extends Error {
  constructor(
    readonly kind: 'unavailable' | 'invalid-output' | 'refused',
    message: string,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

const PROVIDER_STORAGE_KEY = 'provider';

// Complete each HTTP attempt before MV3's 30-second fetch limit.
const REQUEST_TIMEOUT_MS = 26_000;
export const MAX_OUTPUT_TOKENS = 2000;
export const ANSWER_TEMPERATURE = 0.2;

export async function loadProviderSettings(): Promise<ProviderSettings> {
  const saved = (await chrome.storage.local.get(PROVIDER_STORAGE_KEY))[PROVIDER_STORAGE_KEY];
  return saved === undefined ? DEFAULT_PROVIDER_SETTINGS : ProviderSettingsSchema.parse(saved);
}

function keyStatus<T extends { apiKey?: string }>(config: T) {
  const { apiKey, ...settings } = config;
  return { ...settings, hasKey: Boolean(apiKey) };
}

export function providerStatus({ gemini, ollama, groq, openrouter, nvidia, cloudflare }: ProviderSettings): ProviderStatus {
  return {
    gemini: keyStatus(gemini),
    ollama,
    groq: keyStatus(groq),
    openrouter: keyStatus(openrouter),
    nvidia: keyStatus(nvidia),
    cloudflare: keyStatus(cloudflare),
  };
}

function mergeKey<T extends { apiKey?: string | null }>(update: T, savedKey?: string) {
  const { apiKey, ...settings } = update;
  return { ...settings, apiKey: apiKey === null ? undefined : apiKey ?? savedKey };
}

export async function saveProviderSettings(update: ProviderUpdate): Promise<ProviderStatus> {
  const current = await loadProviderSettings();
  const settings = ProviderSettingsSchema.parse({
    gemini: mergeKey(update.gemini, current.gemini.apiKey),
    ollama: update.ollama,
    groq: mergeKey(update.groq, current.groq.apiKey),
    openrouter: mergeKey(update.openrouter, current.openrouter.apiKey),
    nvidia: mergeKey(update.nvidia, current.nvidia.apiKey),
    cloudflare: mergeKey(update.cloudflare, current.cloudflare.apiKey),
  });
  // Persist a single record so the settings and credential changes are atomic.
  await chrome.storage.local.set({ [PROVIDER_STORAGE_KEY]: settings });
  return providerStatus(settings);
}

export function outputSchema<T>(schema: z.ZodType<T>) {
  const { $schema, ...jsonSchema } = z.toJSONSchema(schema, { target: 'draft-7' });
  return jsonSchema;
}

export async function requestJson(url: string, body: object, headers: Record<string, string> = {}): Promise<unknown> {
  let response: Response;
  try {
    // Extension API activity resets MV3's idle timer across sequential fallback attempts.
    await chrome.runtime.getPlatformInfo();
    response = await fetch(url, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ProviderError('unavailable', 'Connection failed or timed out');
  }

  if (!response.ok) {
    // Provider error bodies can echo prompt data. Keep them out of extension messages.
    throw new ProviderError('unavailable', response.status === 429 ? 'Rate limit reached' : `HTTP ${response.status}`);
  }
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new ProviderError('invalid-output', 'Invalid API response JSON');
    throw new ProviderError('unavailable', 'Could not read the response');
  }
}

export function parseCompletion<T>(text: string, schema: z.ZodType<T>): T {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError('invalid-output', 'The answer was not valid JSON');
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues.slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'response'}: ${issue.code}`)
      .join('; ');
    throw new ProviderError('invalid-output', issues);
  }
  return result.data;
}

const ChatResponse = z.object({
  error: z.object({}).nullable().optional(),
  choices: z.array(z.object({
    finish_reason: z.string().nullable().optional(),
    message: z.object({
      content: z.string().nullable().optional(),
      refusal: z.string().nullable().optional(),
    }).optional(),
  })).optional(),
});

export function parseChatCompletion<T>(payload: unknown, schema: z.ZodType<T>): T {
  const response = ChatResponse.safeParse(payload);
  if (!response.success) throw new ProviderError('invalid-output', 'Unexpected chat response format');
  const choice = response.data.choices?.[0];
  if (response.data.error || choice?.finish_reason === 'error') {
    throw new ProviderError('unavailable', 'The model returned an error');
  }
  if (choice?.finish_reason === 'content_filter' || choice?.message?.refusal) {
    throw new ProviderError('refused', 'The model declined the request');
  }
  const text = choice?.message?.content?.trim() ?? '';
  // Prompt-only endpoints sometimes wrap the entire JSON response in a code fence.
  const fenced = /^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i.exec(text);
  return parseCompletion(fenced?.[1] ?? text, schema);
}
