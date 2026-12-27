import type { z } from 'zod';
import {
  ANSWER_TEMPERATURE, MAX_OUTPUT_TOKENS, outputSchema, parseChatCompletion, requestJson, type LLMProvider,
} from './types';

const WORKERS_AI_URL = 'https://api.cloudflare.com/client/v4/accounts';

export function cloudflareProvider(accountId: string, model: string, token: string): LLMProvider {
  return {
    id: 'cloudflare',
    async complete<T>(prompt: string, schema: z.ZodType<T>): Promise<T> {
      const response = await requestJson(`${WORKERS_AI_URL}/${encodeURIComponent(accountId)}/ai/v1/chat/completions`, {
        model,
        messages: [
          { role: 'system', content: `Return a JSON object matching this schema: ${JSON.stringify(outputSchema(schema))}` },
          { role: 'user', content: prompt },
        ],
        stream: false,
        max_tokens: MAX_OUTPUT_TOKENS,
        temperature: ANSWER_TEMPERATURE,
        response_format: { type: 'json_object' },
      }, { Authorization: `Bearer ${token}` });
      return parseChatCompletion(response, schema);
    },
  };
}
