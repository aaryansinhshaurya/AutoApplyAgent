import { useEffect, useState } from 'react';
import { RunsReply } from '../../../lib/messages';
import type { Trace } from '../../../lib/schema';

const SOURCES = {
  cache: 'Cache',
  rules: 'Rules',
  embedding: 'Embeddings',
  llm: 'AI',
  unresolved: 'Unresolved',
} as const;

function RunDetails({ run }: { run: Trace }) {
  const resultByField = new Map(run.fillResults.map((result) => [result.fieldId, result]));
  const filled = run.fillResults.filter(({ status }) => status === 'ok').length;

  return (
    <details className="card">
      <summary className="disclosure-heading">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold" title={run.url}>{run.url || 'Application run'}</span>
          <time className="mt-0.5 block text-xs text-slate-600" dateTime={new Date(run.ts).toISOString()}>{new Date(run.ts).toLocaleString()}</time>
        </span>
        {run.fields.length > 0 && <meter className="completion-meter" aria-label="Application fields filled"
          min={0} max={run.fields.length} value={filled} />}
      </summary>
      <div className="disclosure-content space-y-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
          <div><dt className="text-slate-600">Adapter</dt><dd className="font-medium">{run.adapter}</dd></div>
          <div><dt className="text-slate-600">AI requests</dt><dd className="font-medium">{run.llm.calls}</dd></div>
          <div><dt className="text-slate-600">AI retries</dt><dd className="font-medium">{run.llm.retries}</dd></div>
          <div><dt className="text-slate-600">AI response time</dt><dd className="font-medium">{Math.round(run.llm.ms)} ms</dd></div>
        </dl>
        <ul className="flex flex-wrap gap-2">
          {Object.entries(SOURCES).map(([source, label]) => (
            <li key={source} className="source-chip" data-source={source}>
              {label} <span className="font-semibold">{run.bySource[source as keyof typeof SOURCES]}</span>
            </li>
          ))}
        </ul>
        {run.errors.length > 0 && (
          <ul className="space-y-2">
            {run.errors.map((error, index) => <li key={index} className="notice" data-tone="warning">{error}</li>)}
          </ul>
        )}
        {run.fields.length > 0 && (
          <div className="overflow-x-auto">
            <table className="records">
              <thead>
                <tr><th scope="col">Field</th><th scope="col">Outcome</th></tr>
              </thead>
              <tbody>
                {run.fields.map((field) => {
                  const result = resultByField.get(field.id);
                  const outcome = result?.reason ?? (result?.status === 'ok' ? 'Filled' : 'Not reached');
                  return (
                    <tr key={field.id}>
                      <td className="break-words">{field.label || field.autocomplete || field.type}</td>
                      <td className="text-slate-700">
                        {outcome}
                        {result?.source && <span className="source-chip ml-2" data-source={result.source}>{SOURCES[result.source]}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </details>
  );
}

export default function RunsPage() {
  const [runs, setRuns] = useState<Trace[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void chrome.runtime.sendMessage({ type: 'GET_RUNS' }).then((raw) => {
      const { runs } = RunsReply.parse(raw);
      if (active) setRuns(runs);
    }).catch(() => {
      if (active) setError('Could not load run history.');
    });
    return () => { active = false; };
  }, []);

  return (
    <main className="settings-page">
      <header className="page-heading">
        <h1>Runs</h1>
        <p>Review which fields were filled and which still need attention. The latest 200 runs are saved on this device.</p>
      </header>
      <div className="mt-6 space-y-3" aria-live="polite">
        {error && <p className="notice" data-tone="error">{error}</p>}
        {!runs && !error && <p className="notice">Loading runs…</p>}
        {runs?.length === 0 && (
          <div className="card p-5">
            <h2 className="text-base font-semibold">No autofill runs yet</h2>
            <p className="mt-1 text-sm text-slate-600">Open an application and click Fill this page to start a run.</p>
          </div>
        )}
        {runs?.map((run) => <RunDetails key={run.id} run={run} />)}
      </div>
    </main>
  );
}
