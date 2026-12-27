import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import ProfilePage from './pages/Profile';
import ProviderPage from './pages/Provider';
import RunsPage from './pages/Runs';
import CachePage from './pages/Cache';
import OutreachPage from './pages/Outreach';
import '../../ui.css';

const pages = {
  profile: 'Profile',
  provider: 'AI providers',
  outreach: 'Outreach',
  runs: 'Runs',
  cache: 'Cache',
};
type Page = keyof typeof pages;

function Options() {
  const [page, setPage] = useState<Page>('profile');
  return (
    <>
      <nav aria-label="Extension settings" className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap gap-3 px-5 py-3 sm:px-8">
          {(Object.keys(pages) as Page[]).map((id) => (
            <button key={id} type="button" className={page === id ? 'primary-button' : 'secondary-button'}
              aria-pressed={page === id} onClick={() => setPage(id)}>
              {pages[id]}
            </button>
          ))}
        </div>
      </nav>
      <div hidden={page !== 'profile'}><ProfilePage /></div>
      <div hidden={page !== 'provider'}><ProviderPage /></div>
      <div hidden={page !== 'outreach'}><OutreachPage /></div>
      {page === 'runs' && <RunsPage />}
      {page === 'cache' && <CachePage />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Options />);
