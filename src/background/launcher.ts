import { LAUNCHER_PAGE, launcherBounds } from '../lib/launcher';

export async function showLauncher(tab: chrome.tabs.Tab): Promise<void> {
  if (tab.id === undefined) return;
  const url = new URL(chrome.runtime.getURL(LAUNCHER_PAGE));
  url.searchParams.set('tab', String(tab.id));
  url.searchParams.set('owner', String(tab.windowId));
  const key = `launcher-window:${tab.windowId}`;

  await navigator.locks.request(key, async () => {
    const owner = await chrome.windows.get(tab.windowId);
    const saved: unknown = (await chrome.storage.session.get(key))[key];
    if (typeof saved === 'number') {
      const existing = await chrome.windows.get(saved, { populate: true }).catch(() => undefined);
      const launcher = existing?.tabs?.[0];
      const launcherUrl = launcher?.pendingUrl || launcher?.url;
      if (existing?.type === 'popup' && launcher?.id !== undefined &&
          launcherUrl?.split('?')[0] === chrome.runtime.getURL(LAUNCHER_PAGE)) {
        if (launcherUrl !== url.href) await chrome.tabs.update(launcher.id, { url: url.href });
        await chrome.windows.update(saved, { ...launcherBounds(owner, existing.height ?? 330), focused: true });
        return;
      }
    }
    const created = await chrome.windows.create({
      url: url.href,
      type: 'popup',
      focused: true,
      incognito: Boolean(tab.incognito),
      ...launcherBounds(owner, 330),
    });
    if (created?.id !== undefined) await chrome.storage.session.set({ [key]: created.id });
  });
}
