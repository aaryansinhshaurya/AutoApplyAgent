import { createRoot } from 'react-dom/client';
import { verifyOverlay } from '../../lib/launcher';
import App from './App';
import '../../ui.css';

void verifyOverlay().then((authorized) => {
  if (!authorized) return;
  const root = document.getElementById('root')!;
  createRoot(root).render(<App />);
  let lastHeight = 0;
  new ResizeObserver(() => {
    const height = Math.min(570, Math.ceil(root.getBoundingClientRect().height));
    if (!height || height === lastHeight) return;
    lastHeight = height;
    void chrome.runtime.sendMessage({ type: 'RESIZE_LAUNCHER', height }).catch(() => {});
  }).observe(root);
});
