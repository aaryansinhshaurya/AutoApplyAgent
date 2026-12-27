import { z } from 'zod';
import {
  ANSWER_TEMPERATURE, MAX_OUTPUT_TOKENS, outputSchema, parseChatCompletion, requestJson, type LLMProvider,
} from './types';

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

export function groqProvider(model: string, apiKey: string): LLMProvider {
  return {
    id: 'groq',
    async complete<T>(prompt: string, schema: z.ZodType<T>): Promise<T> {
      // Broader model compatibility through JSON Object Mode. Zod still enforces the schema locally.
      const response = await requestJson(GROQ_CHAT_URL, {
        model,
        messages: [
          { role: 'system', content: `Return one JSON object using this schema: ${JSON.stringify(outputSchema(schema))}` },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        temperature: ANSWER_TEMPERATURE,
        ...(model.startsWith('openai/gpt-oss-') ? { reasoning_effort: 'low' } : {}),
      }, { Authorization: `Bearer ${apiKey}` });
      return parseChatCompletion(response, schema);
    },
  };
}
