import { z } from 'zod';

export const LAUNCHER_PAGE = 'launcher.html';
export const SETTINGS_PAGE = 'options.html';
export type OverlayView = 'launcher' | 'settings';

export const OverlaySession = z.object({
  tabId: z.number().int().nonnegative(),
  windowId: z.number().int().nonnegative(),
  documentId: z.string().optional(),
  token: z.uuid(),
});
export type OverlaySession = z.infer<typeof OverlaySession>;

export const OverlayRequest = z.discriminatedUnion('type', [
  z.object({ type: z.literal('VERIFY_OVERLAY') }),
  z.object({ type: z.literal('OPEN_OVERLAY_SETTINGS') }),
  z.object({ type: z.literal('CLOSE_OVERLAY') }),
  z.object({ type: z.literal('RESIZE_LAUNCHER'), height: z.number().int().positive().max(10_000) }),
]);
export type OverlayRequest = z.infer<typeof OverlayRequest>;

export const OverlayCommand = z.discriminatedUnion('type', [
  z.object({ type: z.literal('TOGGLE_LAUNCHER'), session: OverlaySession }),
  z.object({ type: z.literal('SHOW_SETTINGS'), token: z.uuid() }),
  z.object({ type: z.literal('HIDE_OVERLAY'), token: z.uuid() }),
  z.object({ type: z.literal('SET_LAUNCHER_HEIGHT'), token: z.uuid(), height: z.number().int().positive() }),
]);

export function overlayUrl(view: OverlayView, session: OverlaySession): string {
  const url = new URL(chrome.runtime.getURL(view === 'launcher' ? LAUNCHER_PAGE : SETTINGS_PAGE));
  url.searchParams.set('tab', String(session.tabId));
  url.searchParams.set('owner', String(session.windowId));
  url.searchParams.set('overlay', session.token);
  return url.href;
}

export function launcherTarget(url: string): { tabId: number; windowId: number; token: string } | undefined {
  const params = new URL(url).searchParams;
  const tab = params.get('tab');
  const owner = params.get('owner');
  const token = params.get('overlay');
  if (!token || !tab || !owner || !/^\d+$/.test(tab) || !/^\d+$/.test(owner)) return;
  const tabId = Number(tab);
  const windowId = Number(owner);
  if (Number.isSafeInteger(tabId) && Number.isSafeInteger(windowId)) return { tabId, windowId, token };
}

export async function verifyOverlay(): Promise<boolean> {
  if (window.top === window.self || !launcherTarget(window.location.href)) return false;
  return (await chrome.runtime.sendMessage({ type: 'VERIFY_OVERLAY' }).catch(() => false)) === true;
}
