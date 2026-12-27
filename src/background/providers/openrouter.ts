import type { z } from 'zod';
import { OpenRouterModelSchema } from '../../lib/schema';
import {
  MAX_OUTPUT_TOKENS, outputSchema, parseChatCompletion, ProviderError, requestJson, type LLMProvider,
} from './types';

const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

export function openRouterProvider(model: string, apiKey: string): LLMProvider {
  return {
    id: 'openrouter',
    async complete<T>(prompt: string, schema: z.ZodType<T>): Promise<T> {
      if (!OpenRouterModelSchema.safeParse(model).success) {
        throw new ProviderError('unavailable', 'A free OpenRouter model is required');
      }
      const response = await requestJson(OPENROUTER_CHAT_URL, {
        model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'application_answers', strict: true, schema: outputSchema(schema) },
        },
        provider: {
          require_parameters: true,
          max_price: { prompt: 0, completion: 0, request: 0 },
        },
      }, { Authorization: `Bearer ${apiKey}` });
      return parseChatCompletion(response, schema);
    },
  };
}
