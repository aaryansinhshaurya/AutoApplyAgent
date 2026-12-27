import { orchestrate } from '../background/orchestrator';
import { showLauncher } from '../background/launcher';
import { loadProviderSettings, providerStatus, saveProviderSettings } from '../background/providers/types';
import { learnCorrection } from '../background/resolvers/cache';
import { db } from '../lib/db';
import { handleOutreach } from '../background/outreach/route';
import {
  CacheReply, FillMessage, FillReply, HistoryMessage, LearnMessage, OutreachReply, OutreachRequest,
  ProviderMessage, ProviderReply, RunsReply,
} from '../lib/messages';
import { clearOutreachEditor, clearProgress, loadProgress } from '../lib/storage';
import { LAUNCHER_PAGE, launcherTarget } from '../lib/launcher';

export default defineBackground(() => {
  void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

  chrome.action.onClicked.addListener((tab) => {
    void showLauncher(tab).catch(() => {});
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void Promise.allSettled([clearProgress(tabId), clearOutreachEditor(tabId)]);
  });

  chrome.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    const correction = LearnMessage.safeParse(raw);
    if (correction.success && sender.tab?.id !== undefined) {
      // Corrections can arrive while an earlier frame is still finishing the same run.
      void navigator.locks.request(`autoapply:${sender.tab.id}`, () => learnCorrection(correction.data, sender))
        .then(() => reply(true), () => reply(false));
      return true;
    }
    if (sender.url === chrome.runtime.getURL('options.html')) {
      const history = HistoryMessage.safeParse(raw);
      if (history.success) {
        const request = history.data.type;
        const operation = request === 'GET_RUNS'
          ? db.traces.orderBy('ts').reverse().toArray().then((runs) => RunsReply.parse({ runs }))
          : request === 'GET_CACHE'
            ? db.mappingCache.orderBy('updatedAt').reverse().toArray().then((entries) => CacheReply.parse({ entries }))
            : db.mappingCache.clear().then(() => CacheReply.parse({ entries: [] }));
        void operation.then(reply, () => reply(undefined));
        return true;
      }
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
    if (sender.url?.split('?')[0] !== chrome.runtime.getURL(LAUNCHER_PAGE)) return;
    const target = launcherTarget(sender.url);
    if (!target) return;
    const outreach = OutreachRequest.safeParse(raw);
    if (outreach.success) {
      const message = outreach.data;
      if (message.tabId !== target.tabId) return;
      void navigator.locks.request(`autoapply:outreach:${message.tabId}`, () => handleOutreach(message)).then(
        (result) => reply(OutreachReply.parse(result)),
        () => reply({ kind: 'error', message: 'Could not run outreach. Try again.' }),
      );
      return true;
    }
    const parsed = FillMessage.safeParse(raw);
    if (!parsed.success || parsed.data.tabId !== target.tabId) return;
    const { tabId, resumeId } = parsed.data;

    // A tab has one active fill run even if its popup is closed and reopened.
    void navigator.locks.request(`autoapply:${tabId}`, { ifAvailable: true }, async (lock) => {
      if (!lock) return FillReply.parse({ runId: (await loadProgress(tabId))?.runId ?? '' });
      const runId = crypto.randomUUID();
      await orchestrate(tabId, runId, resumeId);
      return FillReply.parse({ runId });
    }).then(reply, () => reply(undefined));
    return true;
  });
});
