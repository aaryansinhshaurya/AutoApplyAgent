import { createRoot } from 'react-dom/client';
import { launcherBounds, launcherTarget } from '../../lib/launcher';
import App from './App';
import '../../ui.css';

const root = document.getElementById('root')!;
createRoot(root).render(<App />);

const target = launcherTarget(window.location.href);
if (target) {
  const currentWindow = chrome.windows.getCurrent();
  let resizeTimer: number;
  new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      void Promise.all([currentWindow, chrome.windows.get(target.windowId)]).then(([current, owner]) => {
        if (current.id === undefined || current.id === owner.id || current.type !== 'popup') return;
        const preferredHeight = root.getBoundingClientRect().height + Math.max(0, window.outerHeight - window.innerHeight);
        const bounds = launcherBounds(owner, preferredHeight);
        if (bounds.height === window.outerHeight && bounds.width === window.outerWidth &&
            bounds.left === window.screenX && bounds.top === window.screenY) return;
        return chrome.windows.update(current.id, bounds);
      }).catch(() => {});
    }, 50);
  }).observe(root);
}
