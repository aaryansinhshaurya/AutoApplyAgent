import type { z } from 'zod';
import { DEFAULT_MODELS } from '../../lib/schema';
import {
  ANSWER_TEMPERATURE, MAX_OUTPUT_TOKENS, outputSchema, parseChatCompletion, requestJson, type LLMProvider,
} from './types';

const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

export function nvidiaProvider(model: string, apiKey: string): LLMProvider {
  return {
    id: 'nvidia',
    async complete<T>(prompt: string, schema: z.ZodType<T>): Promise<T> {
      const response = await requestJson(NVIDIA_CHAT_URL, {
        model,
        // Prompt-based JSON works with hosted NIM models that lack a schema parameter.
        messages: [
          { role: 'system', content: `Return exactly one JSON object matching this schema: ${JSON.stringify(outputSchema(schema))}` },
          { role: 'user', content: prompt },
        ],
        stream: false,
        max_tokens: MAX_OUTPUT_TOKENS,
        temperature: ANSWER_TEMPERATURE,
        ...(model === DEFAULT_MODELS.nvidia ? { chat_template_kwargs: { enable_thinking: false } } : {}),
      }, { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' });
      return parseChatCompletion(response, schema);
    },
  };
}
