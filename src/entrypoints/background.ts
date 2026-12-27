import { orchestrate } from '../background/orchestrator';
import { authorizedOverlay, clearOverlay, handleOverlayRequest, showLauncher } from '../background/launcher';
import { loadProviderSettings, providerStatus, saveProviderSettings } from '../background/providers/types';
import { learnCorrection } from '../background/resolvers/cache';
import { db } from '../lib/db';
import { handleOutreach } from '../background/outreach/route';
import {
  CacheReply, FillMessage, FillReply, HistoryMessage, LearnMessage, OutreachReply, OutreachRequest,
  ProviderMessage, ProviderReply, RunsReply,
} from '../lib/messages';
import { clearOutreachEditor, clearProgress, loadProgress } from '../lib/storage';
import { LAUNCHER_PAGE, OverlayRequest, SETTINGS_PAGE } from '../lib/launcher';

export default defineBackground(() => {
  void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

  chrome.action.onClicked.addListener((tab) => {
    void showLauncher(tab).catch(() => {});
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void Promise.allSettled([clearProgress(tabId), clearOutreachEditor(tabId), clearOverlay(tabId)]);
  });

  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status === 'loading') {
      void chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
      void chrome.action.setTitle({ tabId, title: 'AutoApplyAgent' }).catch(() => {});
    }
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
    const page = sender.url?.split('?')[0];
    const isSettings = page === chrome.runtime.getURL(SETTINGS_PAGE);
    const isLauncher = page === chrome.runtime.getURL(LAUNCHER_PAGE);
    if (!isSettings && !isLauncher) return;

    void (async () => {
      const standalone = isSettings && sender.url === page && !sender.frameId;
      const session = standalone ? undefined : await authorizedOverlay(sender);
      if (!standalone && !session) return;
      const overlay = OverlayRequest.safeParse(raw);
      if (overlay.success) return session && handleOverlayRequest(session, overlay.data, isLauncher);

      if (isSettings) {
        const history = HistoryMessage.safeParse(raw);
        if (history.success) {
          const request = history.data.type;
          return request === 'GET_RUNS'
            ? db.traces.orderBy('ts').reverse().toArray().then((runs) => RunsReply.parse({ runs }))
            : request === 'GET_CACHE'
              ? db.mappingCache.orderBy('updatedAt').reverse().toArray().then((entries) => CacheReply.parse({ entries }))
              : db.mappingCache.clear().then(() => CacheReply.parse({ entries: [] }));
        }
        const parsed = ProviderMessage.safeParse(raw);
        if (!parsed.success) return;
        const message = parsed.data;
        const result = message.type === 'GET_PROVIDERS'
          ? loadProviderSettings().then(providerStatus)
          : navigator.locks.request('autoapply:provider-settings', () => saveProviderSettings(message.settings));
        return result.then(
          (settings) => ProviderReply.parse({ ok: true, settings }),
          () => ProviderReply.parse({ ok: false, error: 'Could not read or save provider settings.' }),
        );
      }
      if (!session) return;
      const outreach = OutreachRequest.safeParse(raw);
      if (outreach.success) {
        const message = outreach.data;
        if (message.tabId !== session.tabId) return;
        return navigator.locks.request(`autoapply:outreach:${message.tabId}`, () => handleOutreach(message)).then(
          (result) => OutreachReply.parse(result),
          () => ({ kind: 'error', message: 'Could not run outreach. Try again.' }),
        );
      }
      const parsed = FillMessage.safeParse(raw);
      if (!parsed.success || parsed.data.tabId !== session.tabId) return;
      const { tabId, resumeId } = parsed.data;

      // A tab has one active fill run even if its launcher closes and reopens.
      return navigator.locks.request(`autoapply:${tabId}`, { ifAvailable: true }, async (lock) => {
        if (!lock) return FillReply.parse({ runId: (await loadProgress(tabId))?.runId ?? '' });
        const runId = crypto.randomUUID();
        await orchestrate(tabId, runId, resumeId);
        return FillReply.parse({ runId });
      });
    })().then(reply, () => reply(undefined));
    return true;
  });
});
