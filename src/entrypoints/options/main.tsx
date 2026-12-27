import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import ProfilePage from './pages/Profile';
import ProviderPage from './pages/Provider';
import '../../ui.css';

function Options() {
  const [page, setPage] = useState<'profile' | 'provider'>('profile');
  return (
    <>
      <nav aria-label="Extension settings" className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl gap-3 px-5 py-3 sm:px-8">
          <button type="button" className={page === 'profile' ? 'primary-button' : 'secondary-button'}
            aria-pressed={page === 'profile'} onClick={() => setPage('profile')}>
            Profile
          </button>
          <button type="button" className={page === 'provider' ? 'primary-button' : 'secondary-button'}
            aria-pressed={page === 'provider'} onClick={() => setPage('provider')}>
            AI providers
          </button>
        </div>
      </nav>
      <div hidden={page !== 'profile'}><ProfilePage /></div>
      <div hidden={page !== 'provider'}><ProviderPage /></div>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Options />);
