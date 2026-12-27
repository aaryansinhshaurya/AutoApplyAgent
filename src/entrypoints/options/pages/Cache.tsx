import { useEffect, useState } from 'react';
import { CacheReply } from '../../../lib/messages';
import { PROFILE_FIELDS } from '../../../lib/profile-keys';
import type { CacheEntry } from '../../../lib/schema';

const keyNames = new Map(PROFILE_FIELDS.map(({ key, label }) => [key, label]));

export default function CachePage() {
  const [entries, setEntries] = useState<CacheEntry[]>();
  const [clearing, setClearing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void chrome.runtime.sendMessage({ type: 'GET_CACHE' }).then((raw) => {
      const { entries } = CacheReply.parse(raw);
      if (active) setEntries(entries);
    }).catch(() => {
      if (active) setError('Could not load saved mappings.');
    });
    return () => { active = false; };
  }, []);

  async function clear() {
    setClearing(true);
    setMessage('');
    setError('');
    try {
      const response = CacheReply.parse(await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' }));
      setEntries(response.entries);
      setMessage('Saved mappings cleared.');
    } catch {
      setError('Could not clear saved mappings.');
    } finally {
      setClearing(false);
    }
  }

  return (
    <main className="settings-page">
      <header className="page-heading flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>Mapping cache</h1>
          <p>Saved matches between application labels and your profile fields.</p>
        </div>
        <button type="button" className="secondary-button" disabled={!entries?.length || clearing} onClick={() => void clear()}>
          {clearing ? 'Clearing…' : 'Clear mappings'}
        </button>
      </header>

      <div aria-live="polite" className="mt-6">
        {error && <p className="notice" data-tone="error">{error}</p>}
        {message && <p className="notice" data-tone="success">{message}</p>}
        {!entries && !error && <p className="notice">Loading mappings…</p>}
        {entries?.length === 0 && !message && (
          <div className="card p-5">
            <h2 className="text-base font-semibold">No saved mappings yet</h2>
            <p className="mt-1 text-sm text-slate-600">Matches will appear here after autofill learns them.</p>
          </div>
        )}
        {!!entries?.length && (
          <div className="card overflow-x-auto">
            <table className="records">
              <thead>
                <tr>
                  <th scope="col">Application label</th>
                  <th scope="col">Profile field</th>
                  <th scope="col" className="text-right">Fills</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.hash}>
                    <td className="break-words font-semibold">{entry.label || 'Unnamed field'}</td>
                    <td>{keyNames.get(entry.profileKey) ?? entry.profileKey}</td>
                    <td className="text-right tabular-nums">{entry.hits}</td>
                    <td className="whitespace-nowrap text-slate-600">{new Date(entry.updatedAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
