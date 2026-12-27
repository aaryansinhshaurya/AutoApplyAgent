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
    <details className="card group overflow-hidden">
      <summary className="cursor-pointer px-5 py-4 marker:text-teal-800 focus-visible:outline-2 focus-visible:outline-teal-700">
        <span className="ml-2 font-semibold">{new Date(run.ts).toLocaleString()}</span>
        <span className="ml-3 text-sm text-slate-600">{filled} filled · {run.fields.length} scanned</span>
        {run.url && <span className="mt-1 ml-5 block truncate text-sm text-slate-600" title={run.url}>{run.url}</span>}
      </summary>
      <div className="space-y-4 border-t border-stone-200 px-5 py-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
          <div><dt className="text-slate-600">Adapter</dt><dd className="font-medium">{run.adapter}</dd></div>
          <div><dt className="text-slate-600">AI requests</dt><dd className="font-medium">{run.llm.calls}</dd></div>
          <div><dt className="text-slate-600">AI retries</dt><dd className="font-medium">{run.llm.retries}</dd></div>
          <div><dt className="text-slate-600">AI response time</dt><dd className="font-medium">{Math.round(run.llm.ms)} ms</dd></div>
        </dl>
        <ul className="flex flex-wrap gap-2">
          {Object.entries(SOURCES).map(([source, label]) => (
            <li key={source} className="rounded-md bg-stone-100 px-2 py-1 text-xs text-slate-700">
              {label} <span className="font-semibold">{run.bySource[source as keyof typeof SOURCES]}</span>
            </li>
          ))}
        </ul>
        {run.errors.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
            {run.errors.map((error, index) => <li key={index}>{error}</li>)}
          </ul>
        )}
        {run.fields.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-slate-600">
                <tr><th className="px-2 py-2">Field</th><th className="px-2 py-2">Outcome</th></tr>
              </thead>
              <tbody>
                {run.fields.map((field) => {
                  const result = resultByField.get(field.id);
                  const outcome = result?.reason ?? (result?.status === 'ok' ? 'Filled' : 'Not reached');
                  return (
                    <tr key={field.id} className="border-b border-stone-100 last:border-0">
                      <td className="break-words px-2 py-2">{field.label || field.autocomplete || field.type}</td>
                      <td className="px-2 py-2 text-slate-700">{outcome}</td>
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
    <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <h1 className="text-3xl font-semibold tracking-tight">Runs</h1>
      <p className="mt-2 text-sm text-slate-600">The latest 200 autofill runs saved on this device.</p>
      <div className="mt-6 space-y-3" aria-live="polite">
        {error && <p className="text-sm text-red-800">{error}</p>}
        {!runs && !error && <p className="text-sm text-slate-600">Loading runs…</p>}
        {runs?.length === 0 && <p className="card p-5 text-sm text-slate-600">No autofill runs yet.</p>}
        {runs?.map((run) => <RunDetails key={run.id} run={run} />)}
      </div>
    </main>
  );
}
