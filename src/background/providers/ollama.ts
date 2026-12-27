import { z } from 'zod';
import {
  ANSWER_TEMPERATURE, MAX_OUTPUT_TOKENS, outputSchema, parseCompletion, ProviderError, requestJson, type LLMProvider,
} from './types';

const OLLAMA_CHAT_URL = 'http://localhost:11434/api/chat';
const ResponseSchema = z.object({ message: z.object({ content: z.string() }) });

export function ollamaProvider(model: string): LLMProvider {
  return {
    id: 'ollama',
    async complete<T>(prompt: string, schema: z.ZodType<T>): Promise<T> {
      const response = ResponseSchema.safeParse(await requestJson(OLLAMA_CHAT_URL, {
        model,
        messages: [{ role: 'user', content: prompt }],
        format: outputSchema(schema),
        stream: false,
        ...(model.startsWith('qwen3:') ? { think: false } : {}),
        options: { temperature: ANSWER_TEMPERATURE, num_predict: MAX_OUTPUT_TOKENS },
      }));
      if (!response.success) throw new ProviderError('invalid-output', 'Unexpected Ollama response format');
      return parseCompletion(response.data.message.content, schema);
    },
  };
}
