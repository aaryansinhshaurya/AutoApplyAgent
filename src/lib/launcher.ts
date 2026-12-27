export const LAUNCHER_PAGE = 'launcher.html';
const INSET = 16;
const LAUNCHER_WIDTH = 378;
const MAX_HEIGHT = 570;

export function launcherTarget(url: string): { tabId: number; windowId: number } | undefined {
  const params = new URL(url).searchParams;
  const tab = params.get('tab');
  const owner = params.get('owner');
  if (!tab || !owner || !/^\d+$/.test(tab) || !/^\d+$/.test(owner)) return;
  const tabId = Number(tab);
  const windowId = Number(owner);
  if (Number.isSafeInteger(tabId) && Number.isSafeInteger(windowId)) return { tabId, windowId };
}

export function launcherBounds(owner: chrome.windows.Window, preferredHeight: number) {
  const width = Math.min(LAUNCHER_WIDTH, Math.max(250, (owner.width ?? LAUNCHER_WIDTH + 2 * INSET) - 2 * INSET));
  const height = Math.max(150, Math.min(MAX_HEIGHT, Math.ceil(preferredHeight), (owner.height ?? MAX_HEIGHT + 2 * INSET) - 2 * INSET));
  return {
    left: (owner.left ?? 0) + (owner.width ?? width + 2 * INSET) - width - INSET,
    top: (owner.top ?? 0) + (owner.height ?? height + 2 * INSET) - height - INSET,
    width,
    height,
  };
}
