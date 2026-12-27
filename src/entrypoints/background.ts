import { orchestrate } from '../background/orchestrator';
import { loadProviderSettings, providerStatus, saveProviderSettings } from '../background/providers/types';
import { FillMessage, FillReply, ProviderMessage, ProviderReply } from '../lib/messages';
import { clearProgress, loadProgress } from '../lib/storage';

export default defineBackground(() => {
  void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void clearProgress(tabId).catch(() => {});
  });

  chrome.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (sender.url === chrome.runtime.getURL('options.html')) {
      const parsed = ProviderMessage.safeParse(raw);
      if (!parsed.success) return;
      const message = parsed.data;
      const result = message.type === 'GET_PROVIDERS'
        ? loadProviderSettings().then(providerStatus)
        : navigator.locks.request('autoapply:provider-settings', () => saveProviderSettings(message.settings));
      void result.then(
        (settings) => reply(ProviderReply.parse({ ok: true, settings })),
        () => reply(ProviderReply.parse({ ok: false, error: 'Could not read or save provider settings.' })),
      );
      return true;
    }
    if (sender.url !== chrome.runtime.getURL('popup.html')) return;
    const parsed = FillMessage.safeParse(raw);
    if (!parsed.success) return;
    const { tabId } = parsed.data;

    // A tab has one active fill run even if its popup is closed and reopened.
    void navigator.locks.request(`autoapply:${tabId}`, { ifAvailable: true }, async (lock) => {
      if (!lock) return FillReply.parse({ runId: (await loadProgress(tabId))?.runId ?? '' });
      const runId = crypto.randomUUID();
      await orchestrate(tabId, runId);
      return FillReply.parse({ runId });
    }).then(reply, () => reply(undefined));
    return true;
  });
});
