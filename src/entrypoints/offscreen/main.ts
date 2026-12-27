import { EmbedMessage, EmbedReply } from '../../lib/messages';

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const pending = new Map<string, (response: unknown) => void>();

worker.addEventListener('message', (event: MessageEvent<{ id: string; result: unknown }>) => {
  const reply = pending.get(event.data.id);
  pending.delete(event.data.id);
  const response = EmbedReply.safeParse(event.data.result);
  reply?.(response.success ? response.data : { ok: false });
});

worker.addEventListener('error', () => {
  for (const reply of pending.values()) reply({ ok: false });
  pending.clear();
});

chrome.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.tab) return;
  const parsed = EmbedMessage.safeParse(raw);
  if (!parsed.success) return;
  const id = crypto.randomUUID();
  pending.set(id, reply);
  worker.postMessage({ id, texts: parsed.data.texts, wasmBase: chrome.runtime.getURL('ort/') });
  return true;
});
