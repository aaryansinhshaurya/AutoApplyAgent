import { useEffect, useState } from 'react';
import { FillMessage, FillReply, ProgressMessage, type Progress } from '../../lib/messages';
import { loadProgress } from '../../lib/storage';
import OutreachPanel from './Outreach';

const STAGE_LABELS = {
  extract: 'Reading visible fields…',
  resolve: 'Matching fields to your profile…',
  generate: 'Drafting answers for remaining fields…',
  fill: 'Filling saved answers…',
} as const;

export default function App() {
  const [tabId, setTabId] = useState<number>();
  const [tabUrl, setTabUrl] = useState('');
  const [mode, setMode] = useState<'autofill' | 'outreach'>('autofill');
  const [progress, setProgress] = useState<Progress>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (tab?.id === undefined || !tab.url || !/^https?:\/\//i.test(tab.url)) {
        setError('Open the job application you want to fill.');
        return;
      }
      setTabId(tab.id);
      setTabUrl(tab.url);
    }, () => setError('Chrome could not read the current tab.'));
  }, []);

  useEffect(() => {
    if (tabId === undefined) return;
    let current = true;
    let sawLiveProgress = false;
    const receive = (raw: unknown) => {
      const parsed = ProgressMessage.safeParse(raw);
      if (!parsed.success || parsed.data.tabId !== tabId) return;
      sawLiveProgress = true;
      setProgress(parsed.data);
    };
    chrome.runtime.onMessage.addListener(receive);
    void loadProgress(tabId).then((saved) => {
      if (current && !sawLiveProgress) setProgress(saved);
    }).catch(() => {});
    return () => {
      current = false;
      chrome.runtime.onMessage.removeListener(receive);
    };
  }, [tabId]);

  async function fill() {
    if (tabId === undefined || sending) return;
    setSending(true);
    setError('');
    setProgress(undefined);
    try {
      const raw: unknown = await chrome.runtime.sendMessage(FillMessage.parse({ type: 'FILL', tabId }));
      FillReply.parse(raw);
      setProgress(await loadProgress(tabId));
    } catch {
      setError('Could not start autofill. Try again.');
    } finally {
      setSending(false);
    }
  }

  const liveStage = progress?.stage;
  const status = error || progress?.error || (
    liveStage === 'extract' || liveStage === 'resolve' || liveStage === 'fill' || liveStage === 'generate'
      ? STAGE_LABELS[liveStage] : ''
  );

  return (
    <main className={`${mode === 'outreach' ? 'w-md' : 'w-88'} px-5 py-5`}>
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight">AutoApplyAgent</h1>
        <button
          type="button"
          className="secondary-button"
          onClick={() => void chrome.runtime.openOptionsPage()}
        >
          Profile
        </button>
      </header>

      <nav className="mt-4 flex gap-2" aria-label="Extension mode">
        <button type="button" aria-pressed={mode === 'autofill'} className={mode === 'autofill' ? 'primary-button' : 'secondary-button'} onClick={() => setMode('autofill')}>Autofill</button>
        <button type="button" aria-pressed={mode === 'outreach'} className={mode === 'outreach' ? 'primary-button' : 'secondary-button'} onClick={() => setMode('outreach')}>Outreach</button>
      </nav>

      {mode === 'outreach' ? <OutreachPanel tabId={tabId} tabUrl={tabUrl} /> : <>
      <div className="card mt-4 p-4">
        <h2 className="text-sm font-semibold">Current application</h2>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          Use saved details to fill this step, then review the highlighted fields.
        </p>
        <button
          type="button"
          disabled={tabId === undefined || sending}
          onClick={() => void fill()}
          className="primary-button mt-4 w-full"
        >
          {sending ? 'Filling…' : 'Fill'}
        </button>
      </div>

      <section aria-live="polite" aria-atomic="true">
        {status && (
          <p className={`mt-3 text-sm ${error || liveStage === 'error' ? 'text-red-800' : 'text-slate-700'}`}>
            {status}
          </p>
        )}
        {liveStage === 'done' && progress && !progress.error && (
          <>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs text-slate-600">
              {([
                ['Filled', progress.done],
                ['Need review', progress.needsReview ?? 0],
                ['Couldn’t fill', progress.failed ?? 0],
              ] as const).map(([label, count]) => (
                <div key={label} className="card px-1 py-2">
                  <dt>{label}</dt>
                  <dd className="mt-1 text-base font-semibold text-slate-900">{count}</dd>
                </div>
              ))}
            </dl>
            {!!progress.aiDrafts && (
              <p className="mt-3 text-sm text-violet-800">
                Review {progress.aiDrafts} highlighted AI {progress.aiDrafts === 1 ? 'draft' : 'drafts'} before submitting.
              </p>
            )}
            {progress.notice && <p className="mt-3 text-sm text-slate-700">{progress.notice}</p>}
          </>
        )}
      </section>
      </>}
    </main>
  );
}
