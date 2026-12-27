import { OverlayCommand, overlayUrl, type OverlaySession, type OverlayView } from '../lib/launcher';

type Overlay = {
  session: OverlaySession;
  host: HTMLElement;
  root: ShadowRoot;
  frames: Partial<Record<OverlayView, HTMLIFrameElement>>;
  active?: OverlayView;
  launcherReady?: (ready: boolean) => void;
};

const overlayStyle = `
  iframe {
    position: fixed;
    display: block;
    box-sizing: border-box;
    right: 16px;
    border: 1px solid rgb(255 255 255 / .85);
    border-radius: 22px;
    background: #f9fbf7;
    box-shadow: 0 16px 48px #152b2250;
    pointer-events: auto;
    color-scheme: light;
  }
  iframe[hidden] { display: none; }
  iframe[data-view="launcher"] {
    bottom: 16px;
    width: min(352px, calc(100vw - 32px));
    height: min(var(--launcher-height, 220px), calc(100dvh - 32px), 570px);
  }
  iframe[data-view="settings"] {
    top: 12px;
    right: 12px;
    width: min(446px, calc(100vw - 24px));
    height: calc(100dvh - 24px);
  }
  @media (prefers-reduced-motion: no-preference) {
    iframe[data-view="settings"]:not([hidden]) { animation: dock-in 180ms ease-out; }
    @keyframes dock-in {
      from { transform: translateX(14px); opacity: .65; }
      to { transform: translateX(0); opacity: 1; }
    }
  }
`;

function createOverlay(session: OverlaySession): Overlay {
  const host = document.createElement('div');
  host.setAttribute('popover', 'manual');
  for (const [name, value] of Object.entries({
    all: 'initial', position: 'fixed', inset: '0', margin: '0', padding: '0',
    border: '0', background: 'transparent', 'pointer-events': 'none', 'z-index': '2147483647',
  })) {
    host.style.setProperty(name, value, 'important');
  }
  const root = host.attachShadow({ mode: 'closed' });
  const styles = new CSSStyleSheet();
  styles.replaceSync(overlayStyle);
  root.adoptedStyleSheets = [styles];
  document.documentElement.append(host);
  return { session, host, root, frames: {} };
}

function show(overlay: Overlay, view: OverlayView): HTMLIFrameElement {
  const previous = overlay.active && overlay.frames[overlay.active];
  if (previous) previous.hidden = true;
  if (!overlay.host.matches(':popover-open')) overlay.host.showPopover();
  let frame = overlay.frames[view];
  if (!frame) {
    frame = document.createElement('iframe');
    frame.dataset.view = view;
    frame.title = view === 'launcher' ? 'AutoApplyAgent' : 'AutoApplyAgent Settings';
    frame.allow = 'clipboard-write';
    frame.src = overlayUrl(view, overlay.session);
    overlay.frames[view] = frame;
    frame.addEventListener('load', () => {
      if (overlay.active === view) frame?.focus();
    });
    overlay.root.append(frame);
  }
  overlay.active = view;
  frame.hidden = false;
  return frame;
}

function hide(overlay: Overlay) {
  if (overlay.active) {
    const frame = overlay.frames[overlay.active];
    if (frame) frame.hidden = true;
    overlay.active = undefined;
  }
  if (overlay.host.matches(':popover-open')) overlay.host.hidePopover();
}

export default defineContentScript({
  registration: 'runtime',
  main(ctx) {
    let overlay: Overlay | undefined;

    const listener: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (raw, sender, reply) => {
      if (sender.id !== chrome.runtime.id) return;
      const parsed = OverlayCommand.safeParse(raw);
      if (!parsed.success) return;
      const command = parsed.data;
      if (command.type === 'TOGGLE_LAUNCHER') {
        if (overlay?.session.token !== command.session.token || !overlay.host.isConnected) {
          overlay?.host.remove();
          overlay = createOverlay(command.session);
        }
        if (overlay.active === 'launcher') {
          hide(overlay);
          reply(true);
          return;
        }
        const current = overlay;
        const frame = show(current, 'launcher');
        if (frame.hasAttribute('data-ready')) {
          frame.focus();
          reply(true);
          return;
        }
        const timeout = ctx.setTimeout(() => {
          current.launcherReady = undefined;
          if (current.active === 'launcher') hide(current);
          frame.remove();
          delete current.frames.launcher;
          reply(false);
        }, 3000);
        current.launcherReady = (ready) => {
          window.clearTimeout(timeout);
          current.launcherReady = undefined;
          reply(ready);
        };
        return true;
      }
      if (!overlay || overlay.session.token !== command.token) return;
      if (command.type === 'SHOW_SETTINGS') {
        show(overlay, 'settings').focus();
      } else if (command.type === 'HIDE_OVERLAY') {
        hide(overlay);
      } else {
        const frame = overlay.frames.launcher;
        if (!frame) return;
        const firstSize = !frame.hasAttribute('data-ready');
        frame.style.setProperty('--launcher-height', `${command.height + 2}px`);
        frame.setAttribute('data-ready', '');
        if (firstSize && overlay.active === 'launcher') frame.focus();
        overlay.launcherReady?.(true);
      }
      reply(true);
    };

    const dismiss = (event: KeyboardEvent) => {
      if (event.isTrusted && event.key === 'Escape' && overlay?.active) hide(overlay);
    };
    ctx.addEventListener(window, 'keydown', dismiss);
    chrome.runtime.onMessage.addListener(listener);
    ctx.onInvalidated(() => {
      chrome.runtime.onMessage.removeListener(listener);
      overlay?.host.remove();
    });
  },
});
