import { z } from 'zod';
import {
  ANSWER_TEMPERATURE, MAX_OUTPUT_TOKENS, outputSchema, parseCompletion, ProviderError, requestJson, type LLMProvider,
} from './types';

const GEMINI_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const ResponseSchema = z.object({
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  candidates: z.array(z.object({
    finishReason: z.string().optional(),
    content: z.object({
      parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).default([]),
    }).optional(),
  })).optional(),
});

export function geminiProvider(model: string, apiKey: string): LLMProvider {
  return {
    id: 'gemini',
    async complete<T>(prompt: string, schema: z.ZodType<T>): Promise<T> {
      const modelId = encodeURIComponent(model.replace(/^models\//, ''));
      const response = ResponseSchema.safeParse(await requestJson(
        `${GEMINI_MODELS_URL}/${modelId}:generateContent`,
        {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: outputSchema(schema),
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            temperature: ANSWER_TEMPERATURE,
            ...(modelId.startsWith('gemini-3.1-flash-lite') ? { thinkingConfig: { thinkingLevel: 'MINIMAL' } } : {}),
          },
        },
        { 'x-goog-api-key': apiKey },
      ));
      if (!response.success) throw new ProviderError('invalid-output', 'Unexpected Gemini response format');
      const candidate = response.data.candidates?.[0];
      if (response.data.promptFeedback?.blockReason ||
          /^(SAFETY|BLOCKLIST|PROHIBITED_CONTENT|SPII|RECITATION)$/.test(candidate?.finishReason ?? '')) {
        throw new ProviderError('refused', 'Gemini declined the request');
      }
      return parseCompletion(
        candidate?.content?.parts.filter((part) => !part.thought).map((part) => part.text ?? '').join('') ?? '',
        schema,
      );
    },
  };
}
