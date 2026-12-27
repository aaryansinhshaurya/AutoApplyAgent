import { createRoot } from 'react-dom/client';
import { useRef, useState } from 'react';
import { Database, Ellipsis, History, MessageSquare, Puzzle, Sparkles, UserRound, X } from 'lucide-react';
import ProfilePage from './pages/Profile';
import ProviderPage from './pages/Provider';
import RunsPage from './pages/Runs';
import CachePage from './pages/Cache';
import OutreachPage from './pages/Outreach';
import ExtensionPage from './pages/Extension';
import Brand from '../../ui/Brand';
import { verifyOverlay } from '../../lib/launcher';
import '../../ui.css';

const primaryPages = {
  profile: { label: 'Profile', Icon: UserRound },
  provider: { label: 'AI providers', Icon: Sparkles },
  outreach: { label: 'Outreach', Icon: MessageSquare },
};
const morePages = {
  extension: { label: 'Extension', Icon: Puzzle },
  runs: { label: 'Runs', Icon: History },
  cache: { label: 'Cache', Icon: Database },
};
type Page = keyof typeof primaryPages | keyof typeof morePages;

function Options({ embedded }: { embedded: boolean }) {
  const [page, setPage] = useState<Page>('profile');
  const moreMenu = useRef<HTMLElement>(null);

  function openPage(next: Page) {
    setPage(next);
    if (moreMenu.current?.matches(':popover-open')) moreMenu.current.hidePopover();
    window.scrollTo(0, 0);
  }

  return (
    <div className="app-shell">
      <header className="settings-header">
        <Brand />
        <nav aria-label="Extension settings" className="settings-nav">
          {(Object.keys(primaryPages) as (keyof typeof primaryPages)[]).map((id) => {
            const { label, Icon } = primaryPages[id];
            return (
              <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => openPage(id)}>
                <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>
        <div className="settings-controls">
          <button type="button" className="settings-more" popoverTarget="settings-more-pages"
            aria-label="More settings" title="More settings" data-active={page in morePages}>
            <Ellipsis size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {embedded && <button type="button" className="settings-close" aria-label="Close Settings" title="Close Settings"
            onClick={() => void closeSettings()}>
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>}
        </div>
        <nav ref={moreMenu} id="settings-more-pages" className="settings-more-menu" popover="auto" aria-label="More settings pages">
          {(Object.keys(morePages) as (keyof typeof morePages)[]).map((id) => {
            const { label, Icon } = morePages[id];
            return (
              <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => openPage(id)}>
                <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>
      </header>
      <div className="min-w-0">
        <div hidden={page !== 'profile'}><ProfilePage /></div>
        <div hidden={page !== 'provider'}><ProviderPage /></div>
        <div hidden={page !== 'outreach'}><OutreachPage /></div>
        {page === 'runs' && <RunsPage />}
        {page === 'cache' && <CachePage />}
        {page === 'extension' && <ExtensionPage />}
      </div>
    </div>
  );
}

function closeSettings() {
  return chrome.runtime.sendMessage({ type: 'CLOSE_OVERLAY' }).catch(() => {});
}

const embedded = window.top !== window.self;
void (async () => {
  if (embedded && !await verifyOverlay()) return;
  if (embedded) {
    document.body.classList.add('settings-dock');
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector(':popover-open')) {
        void closeSettings();
      }
    });
  }
  createRoot(document.getElementById('root')!).render(<Options embedded={embedded} />);
})();
