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
    <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Mapping cache</h1>
          <p className="mt-2 text-sm text-slate-600">Saved links between application labels and profile fields.</p>
        </div>
        <button type="button" className="secondary-button" disabled={!entries?.length || clearing} onClick={() => void clear()}>
          {clearing ? 'Clearing…' : 'Clear mappings'}
        </button>
      </header>

      <div aria-live="polite" className="mt-6">
        {error && <p className="text-sm text-red-800">{error}</p>}
        {message && <p className="text-sm text-teal-800">{message}</p>}
        {!entries && !error && <p className="text-sm text-slate-600">Loading mappings…</p>}
        {entries?.length === 0 && !message && <p className="card p-5 text-sm text-slate-600">No saved mappings yet.</p>}
        {!!entries?.length && (
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-slate-700">
                <tr>
                  <th className="px-4 py-3">Application label</th>
                  <th className="px-4 py-3">Profile field</th>
                  <th className="px-4 py-3 text-right">Fills</th>
                  <th className="px-4 py-3">Updated</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.hash} className="border-b border-stone-100 last:border-0">
                    <td className="break-words px-4 py-3 font-medium">{entry.label || 'Unnamed field'}</td>
                    <td className="px-4 py-3">{keyNames.get(entry.profileKey) ?? entry.profileKey}</td>
                    <td className="px-4 py-3 text-right">{entry.hits}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{new Date(entry.updatedAt).toLocaleDateString()}</td>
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
