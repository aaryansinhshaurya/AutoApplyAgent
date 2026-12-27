import { launcherTarget, OverlaySession, type OverlayRequest } from '../lib/launcher';

const SCRIPT = 'content-scripts/overlay.js';
const sessionKey = (tabId: number) => `overlay:${tabId}`;
const ACTION_TITLE = 'AutoApplyAgent';

function overlayAddress(session: OverlaySession): { documentId: string } | { frameId: 0 } {
  return session.documentId ? { documentId: session.documentId } : { frameId: 0 };
}

async function getSession(tabId: number): Promise<OverlaySession | undefined> {
  const key = sessionKey(tabId);
  const result = OverlaySession.safeParse((await chrome.storage.session.get(key))[key]);
  return result.success ? result.data : undefined;
}

export function clearOverlay(tabId: number): Promise<void> {
  return chrome.storage.session.remove(sessionKey(tabId));
}

async function injectOverlay(tabId: number) {
  for (const wait of [0, 200, 400, 800, 1200, 1600]) {
    if (wait) await new Promise<void>((resolve) => setTimeout(resolve, wait));
    try {
      const [frame] = await chrome.scripting.executeScript({ target: { tabId }, files: [SCRIPT] });
      return frame;
    } catch (error) {
      if (!(error instanceof Error) || !/frame .*not ready/i.test(error.message) || wait === 1600) throw error;
    }
  }
}

export async function showLauncher(tab: chrome.tabs.Tab): Promise<void> {
  const tabId = tab.id;
  if (tabId === undefined) return;
  await navigator.locks.request(sessionKey(tabId), async () => {
    const existing = await getSession(tabId);
    const toggle = (session: OverlaySession): Promise<unknown> =>
      chrome.tabs.sendMessage(tabId, { type: 'TOGGLE_LAUNCHER', session }, overlayAddress(session));
    let opened = existing?.windowId === tab.windowId ? await toggle(existing).catch(() => undefined) : undefined;
    if (opened === undefined) {
      const frame = await injectOverlay(tabId);
      if (!frame) throw Error('The page is unavailable');
      const session: OverlaySession = { tabId, windowId: tab.windowId, documentId: frame.documentId, token: crypto.randomUUID() };
      await chrome.storage.session.set({ [sessionKey(tabId)]: session });
      opened = await toggle(session);
    }
    if (opened !== true) throw Error('The page blocked the launcher');
    await chrome.action.setBadgeText({ tabId, text: '' });
    await chrome.action.setTitle({ tabId, title: ACTION_TITLE });
  }).catch(async () => {
    await Promise.allSettled([
      chrome.action.setBadgeText({ tabId, text: '!' }),
      chrome.action.setTitle({ tabId, title: 'AutoApplyAgent — Open an application webpage to use the launcher' }),
    ]);
  });
}

export async function authorizedOverlay(sender: chrome.runtime.MessageSender): Promise<OverlaySession | undefined> {
  if (!sender.url || !sender.frameId || sender.tab?.id === undefined) return;
  const target = launcherTarget(sender.url);
  if (target?.tabId !== sender.tab.id || target.windowId !== sender.tab.windowId) return;
  const session = await getSession(target.tabId);
  if (session?.token === target.token && session.windowId === target.windowId) return session;
}

export async function handleOverlayRequest(session: OverlaySession, request: OverlayRequest, isLauncher: boolean): Promise<boolean> {
  if (request.type === 'VERIFY_OVERLAY') return true;
  if (!isLauncher && request.type !== 'CLOSE_OVERLAY') return false;
  const { token, tabId } = session;
  const command = request.type === 'OPEN_OVERLAY_SETTINGS' ? { type: 'SHOW_SETTINGS', token }
    : request.type === 'CLOSE_OVERLAY' ? { type: 'HIDE_OVERLAY', token }
      : { type: 'SET_LAUNCHER_HEIGHT', token, height: request.height };
  return (await chrome.tabs.sendMessage(tabId, command, overlayAddress(session))) === true;
}
