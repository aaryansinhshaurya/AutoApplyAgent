import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import { EmbedReply } from '../../lib/messages';

// The revision pins both the tokenizer and the quantized weights used by stored vectors.
const MODEL = 'Xenova/all-MiniLM-L6-v2';
const REVISION = '751bff37182d3f1213fa05d7196b954e230abad9';
const INFERENCE_BATCH = 8;
const MAX_CACHED_VECTORS = 512;

let model: Promise<FeatureExtractionPipeline> | undefined;
let queue = Promise.resolve();
const cached = new Map<string, number[]>();

function loadModel(wasmBase: string): Promise<FeatureExtractionPipeline> {
  if (!model) {
    const wasm = env.backends.onnx?.wasm;
    if (!wasm) return Promise.reject(new Error('ONNX WebAssembly backend is unavailable'));
    wasm.wasmPaths = wasmBase;
    wasm.numThreads = 1;
    wasm.proxy = false;
    env.allowLocalModels = false;
    env.useWasmCache = false;
    model = pipeline('feature-extraction', MODEL, { device: 'wasm', dtype: 'q8', revision: REVISION })
      .catch((error: unknown) => {
        model = undefined;
        throw error;
      });
  }
  return model;
}

self.addEventListener('message', (event: MessageEvent<{ id: string; texts: string[]; wasmBase: string }>) => {
  const { id, texts, wasmBase } = event.data;
  queue = queue.then(async () => {
    try {
      const vectors = new Map<string, number[]>();
      const uncached: string[] = [];
      for (const text of new Set(texts)) {
        const vector = cached.get(text);
        if (vector) vectors.set(text, vector);
        else uncached.push(text);
      }
      if (uncached.length) {
        const extract = await loadModel(wasmBase);
        for (let index = 0; index < uncached.length; index += INFERENCE_BATCH) {
          const batch = uncached.slice(index, index + INFERENCE_BATCH);
          const tensor = await extract(batch, { pooling: 'mean', normalize: true });
          const extracted = EmbedReply.parse({ ok: true, vectors: tensor.tolist() });
          if (!extracted.ok || extracted.vectors.length !== batch.length) throw new Error('Incomplete embeddings');
          batch.forEach((text, offset) => {
            const vector = extracted.vectors[offset];
            if (!vector) throw new Error('Missing embedding');
            vectors.set(text, vector);
            cached.set(text, vector);
          });
        }
        while (cached.size > MAX_CACHED_VECTORS) {
          const oldest = cached.keys().next();
          if (oldest.done) break;
          cached.delete(oldest.value);
        }
      }
      self.postMessage({ id, result: EmbedReply.parse({ ok: true, vectors: texts.map((text) => vectors.get(text)) }) });
    } catch {
      self.postMessage({ id, result: { ok: false } });
    }
  });
});
