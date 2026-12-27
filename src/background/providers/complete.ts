import type { z } from 'zod';
import { PROVIDER_LABELS, PROVIDER_ORDER, type LLMStats, type ProviderSettings } from '../../lib/schema';
import { cloudflareProvider } from './cloudflare';
import { geminiProvider } from './gemini';
import { groqProvider } from './groq';
import { nvidiaProvider } from './nvidia';
import { ollamaProvider } from './ollama';
import { openRouterProvider } from './openrouter';
import { ProviderError, type LLMProvider } from './types';

// Retry malformed output once. An unavailable provider passes the request to the next provider.
const MAX_INVALID_OUTPUT_RETRIES = 1;

export function configuredProviders(settings: ProviderSettings): LLMProvider[] {
  const factories = { gemini: geminiProvider, groq: groqProvider, openrouter: openRouterProvider, nvidia: nvidiaProvider };
  return PROVIDER_ORDER.flatMap((id): LLMProvider[] => {
    if (id === 'ollama') return settings.ollama.enabled ? [ollamaProvider(settings.ollama.model)] : [];
    if (id === 'cloudflare') {
      const { enabled, accountId, model, apiKey } = settings.cloudflare;
      return enabled && accountId && apiKey ? [cloudflareProvider(accountId, model, apiKey)] : [];
    }
    const { enabled, model, apiKey } = settings[id];
    return enabled && apiKey ? [factories[id](model, apiKey)] : [];
  });
}

async function completeWithRetry<T>(provider: LLMProvider, prompt: string, schema: z.ZodType<T>, stats: LLMStats): Promise<T> {
  let attemptPrompt = prompt;
  for (let attempt = 0; ; attempt += 1) {
    try {
      stats.calls += 1;
      return await provider.complete(attemptPrompt, schema);
    } catch (error) {
      if (!(error instanceof ProviderError) || error.kind !== 'invalid-output' || attempt >= MAX_INVALID_OUTPUT_RETRIES) {
        throw error;
      }
      stats.retries += 1;
      attemptPrompt = [
        prompt,
        'The previous response failed JSON validation.',
        error.message,
        'Return only the corrected JSON object with every required property.',
      ].join('\n');
    }
  }
}

type Completion<T> =
  | { ok: true; value: T; stats: LLMStats }
  | { ok: false; message: string; stats: LLMStats };

export async function completeWithProviders<T>(providers: LLMProvider[], prompt: string, schema: z.ZodType<T>): Promise<Completion<T>> {
  const stats: LLMStats = { calls: 0, retries: 0, ms: 0 };
  const unavailable: string[] = [];
  for (const provider of providers) {
    const label = PROVIDER_LABELS[provider.id];
    const started = performance.now();
    try {
      return { ok: true, value: await completeWithRetry(provider, prompt, schema, stats), stats };
    } catch (error) {
      if (error instanceof ProviderError && error.kind === 'unavailable') {
        unavailable.push(`${label} (${error.message})`);
        continue;
      }
      const message = error instanceof ProviderError && error.kind === 'refused'
        ? `${label} declined the request.`
        : `${label} could not return a valid response.`;
      return { ok: false, message, stats };
    } finally {
      stats.ms += performance.now() - started;
    }
  }
  return {
    ok: false,
    message: unavailable.length
      ? `The configured AI providers were unavailable. ${unavailable.join(', ')}.`
      : 'Enable an AI provider in Options to generate a draft.',
    stats,
  };
}
