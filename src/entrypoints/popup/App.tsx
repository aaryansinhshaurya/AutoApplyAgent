import { useEffect, useState } from 'react';
import { ArrowRight, CircleAlert, Globe, Info, Settings, Sparkles, X } from 'lucide-react';
import { launcherTarget } from '../../lib/launcher';
import { FillMessage, FillReply, ProgressMessage, type Progress } from '../../lib/messages';
import { defaultResume } from '../../lib/profile';
import { loadProfile, loadProgress } from '../../lib/storage';
import Brand from '../../ui/Brand';
import OutreachPanel from './Outreach';

const STAGE_LABELS = {
  extract: 'Reading visible fields…',
  resolve: 'Matching fields to your profile…',
  generate: 'Drafting answers for remaining fields…',
  fill: 'Filling saved answers…',
} as const;
const target = launcherTarget(window.location.href);

async function closeLauncher() {
  await chrome.runtime.sendMessage({ type: 'CLOSE_OVERLAY' });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<{ id: number; url: string } | null>();
  const tabId = activeTab?.id;
  const tabUrl = activeTab?.url ?? '';
  const [mode, setMode] = useState<'autofill' | 'outreach'>('autofill');
  const [progress, setProgress] = useState<Progress>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [resumeChoices, setResumeChoices] = useState<{ id: string; name: string }[]>([]);
  const [resumeId, setResumeId] = useState('');

  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) void closeLauncher().catch(() => {});
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, []);

  useEffect(() => {
    if (!target) {
      setActiveTab(null);
      return;
    }
    const { tabId, windowId } = target;
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      void chrome.tabs.get(tabId).then((tab) => {
        if (request !== revision) return;
        setActiveTab(tab.active && tab.windowId === windowId && tab.url && /^https?:\/\//i.test(tab.url)
          ? { id: tabId, url: tab.url } : null);
      }, () => {
        if (request === revision) setActiveTab(null);
      });
    };
    const activate: Parameters<typeof chrome.tabs.onActivated.addListener>[0] = (event) => {
      if (event.windowId === windowId) refresh();
    };
    const update: Parameters<typeof chrome.tabs.onUpdated.addListener>[0] = (id, change) => {
      if (id === tabId && (change.url !== undefined || change.status === 'complete')) refresh();
    };
    const remove = (id: number) => {
      if (id === tabId) {
        revision++;
        setActiveTab(null);
      }
    };
    chrome.tabs.onActivated.addListener(activate);
    chrome.tabs.onUpdated.addListener(update);
    chrome.tabs.onRemoved.addListener(remove);
    refresh();
    return () => {
      revision++;
      chrome.tabs.onActivated.removeListener(activate);
      chrome.tabs.onUpdated.removeListener(update);
      chrome.tabs.onRemoved.removeListener(remove);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void loadProfile().then((profile) => {
      if (!active) return;
      setResumeChoices(profile.resumes.map(({ id, name }) => ({ id, name })));
      setResumeId(defaultResume(profile)?.id ?? '');
    }).catch(() => {});
    return () => { active = false; };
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
  }, [tabId, tabUrl]);

  async function openSettings() {
    const opened = await chrome.runtime.sendMessage({ type: 'OPEN_OVERLAY_SETTINGS' });
    if (opened !== true) setError('Could not open Settings. Try again.');
  }

  async function fill() {
    if (tabId === undefined || sending) return;
    setSending(true);
    setError('');
    setProgress(undefined);
    try {
      const raw: unknown = await chrome.runtime.sendMessage(
        FillMessage.parse({ type: 'FILL', tabId, resumeId: resumeChoices.length > 1 ? resumeId : undefined }),
      );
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
  const hostname = tabUrl ? new URL(tabUrl).hostname.replace(/^www\./, '') : '';
  const hasError = Boolean(error || progress?.error || liveStage === 'error');
  const StatusIcon = hasError ? CircleAlert : Info;

  return (
    <main className="popup-shell">
      <header className="popup-top">
        <div className="flex items-center justify-between gap-3">
          <h1><Brand /></h1>
          <div className="flex items-center gap-1">
            <button type="button" className="popup-settings" aria-label="Open Settings on the right" title="Settings"
              onClick={() => void openSettings().catch(() => setError('Could not open Settings.'))}>
              <Settings size={17} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <button type="button" className="popup-settings" aria-label="Close launcher" title="Close"
              onClick={() => void closeLauncher().catch(() => {})}>
              <X size={17} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
        <nav className="popup-nav" aria-label="Extension mode">
          <button type="button" aria-pressed={mode === 'autofill'} onClick={() => setMode('autofill')}>Autofill</button>
          <button type="button" aria-pressed={mode === 'outreach'} onClick={() => setMode('outreach')}>Outreach</button>
        </nav>
      </header>

      <div className="popup-body">
        {mode === 'outreach' ? <OutreachPanel tabId={tabId} tabUrl={tabUrl} /> : (
          <>
            <section aria-labelledby="autofill-title">
              <h2 id="autofill-title" className="popup-title">Fill a job application</h2>
              {hostname ? (
                <p className="popup-status mt-2">
                  <Globe size={15} strokeWidth={1.5} aria-hidden="true" />
                  <span className="truncate" title={hostname}>{hostname}</span>
                </p>
              ) : (
                <p className="popup-status mt-2" aria-live="polite">
                  {!error && (
                    <>
                      <Info size={15} strokeWidth={1.5} aria-hidden="true" />
                      {activeTab === null ? 'Open the application in this tab to get started.' : 'Checking the current tab…'}
                    </>
                  )}
                </p>
              )}
              {hostname && resumeChoices.length > 1 && <label className="field-label mt-3">
                Resume
                <select className="field-input" value={resumeId} disabled={sending} onChange={(event) => setResumeId(event.target.value)}>
                  {resumeChoices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>}
              <button
                type="button"
                disabled={tabId === undefined || sending}
                onClick={() => void fill()}
                className="primary-button mt-4 w-full"
              >
                {sending ? 'Filling…' : 'Auto Fill'}
                {!sending && <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />}
              </button>
            </section>

            <section className="space-y-2 [&:not(:empty)]:mt-3" aria-live="polite" aria-atomic="true">
              {status && <p className="popup-status" data-tone={hasError ? 'error' : undefined}>
                <StatusIcon size={15} strokeWidth={1.5} aria-hidden="true" />{status}
              </p>}
              {liveStage === 'done' && progress && !hasError && (
                <>
                  <dl className="result-grid">
                    {([
                      ['Filled', progress.done],
                      ['Need review', progress.needsReview ?? 0],
                      ['Couldn’t fill', progress.failed ?? 0],
                    ] as const).map(([label, count]) => (
                      <div key={label} className="result-cell">
                        <dt>{label}</dt>
                        <dd>{count}</dd>
                      </div>
                    ))}
                  </dl>
                  {!!progress.aiDrafts && <p className="popup-status" data-tone="draft">
                    <Sparkles size={15} strokeWidth={1.5} aria-hidden="true" />
                    Review {progress.aiDrafts} highlighted AI {progress.aiDrafts === 1 ? 'draft' : 'drafts'} before submitting.
                  </p>}
                  {progress.notice && <p className="popup-status" data-tone="warning">
                    <Info size={15} strokeWidth={1.5} aria-hidden="true" />{progress.notice}
                  </p>}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
