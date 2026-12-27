import { useEffect, useState, type FormEvent } from 'react';
import { readFileAsBase64 } from '../../../lib/files';
import { DEFAULT_OUTREACH_SETTINGS, MAX_OUTREACH_FILES, MAX_RESUME_BYTES, type OutreachSettings } from '../../../lib/schema';
import { loadOutreachSettings, saveOutreachSettings } from '../../../lib/storage';

export default function OutreachPage() {
  const [settings, setSettings] = useState<OutreachSettings>(DEFAULT_OUTREACH_SETTINGS);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    void loadOutreachSettings().then((stored) => {
      setSettings(stored);
      setReady(true);
    }).catch(() => setFeedback({ text: 'Could not load outreach settings.', error: true }));
  }, []);

  function update(changes: Partial<OutreachSettings>) {
    setSettings((current) => ({ ...current, ...changes }));
    setFeedback(undefined);
  }

  async function addFiles(files: File[]) {
    if (busy || !files.length) return;
    if (settings.files.length + files.length > MAX_OUTREACH_FILES ||
        files.some(({ size }) => size < 1 || size > MAX_RESUME_BYTES)) {
      setFeedback({ text: `Choose up to ${MAX_OUTREACH_FILES} additional files, each up to 5 MB.`, error: true });
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      const loaded = await Promise.all(files.map(async (file) => ({
        id: crypto.randomUUID(),
        file: {
          name: file.name,
          type: file.type || 'application/octet-stream',
          base64: await readFileAsBase64(file),
        },
      })));
      setSettings((current) => ({ ...current, files: [...current.files, ...loaded] }));
    } catch {
      setFeedback({ text: 'An attachment could not be read.', error: true });
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await saveOutreachSettings(settings);
      setFeedback({ text: 'Outreach settings saved.' });
    } catch {
      setFeedback({ text: 'Could not save outreach settings.', error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <header className="mb-7">
        <h1 className="text-3xl font-semibold tracking-tight">Outreach</h1>
        <p className="mt-2 text-sm text-slate-600">Set defaults for your LinkedIn messages and Gmail drafts.</p>
      </header>
      <form onSubmit={(event) => void save(event)}>
        <fieldset disabled={!ready || busy} className="space-y-4">
          <section className="card grid gap-4 p-5">
            <label className="field-label">Default goal
              <input className="field-input" maxLength={450} value={settings.goal} onChange={(event) => update({ goal: event.target.value })} />
            </label>
            <label className="field-label">LinkedIn template
              <textarea className="field-input" rows={4} maxLength={1700} value={settings.linkedinTemplate}
                placeholder="Optional example or tone instructions"
                onChange={(event) => update({ linkedinTemplate: event.target.value })} />
            </label>
            <label className="field-label">Email template
              <textarea className="field-input" rows={4} maxLength={1700} value={settings.emailTemplate}
                placeholder="Optional example or tone instructions"
                onChange={(event) => update({ emailTemplate: event.target.value })} />
            </label>
            <label className="field-label">Signature
              <textarea className="field-input" rows={3} maxLength={240} value={settings.signature}
                onChange={(event) => update({ signature: event.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field-label">LinkedIn connection note limit
                <input type="number" className="field-input" required min={50} max={300} value={settings.linkedInNoteLimit}
                  onChange={(event) => update({ linkedInNoteLimit: Number(event.target.value) })} />
              </label>
              <label className="field-label">LinkedIn message drafting limit
                <input type="number" className="field-input" required min={100} max={3000} value={settings.linkedInMessageLimit}
                  onChange={(event) => update({ linkedInMessageLimit: Number(event.target.value) })} />
              </label>
            </div>
            <p className="text-sm text-slate-600">Set the connection-note limit to match your LinkedIn account.</p>
          </section>
          <section className="card space-y-3 p-5">
            <h2 className="text-base font-semibold">Email attachments</h2>
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" className="accent-teal-800" checked={settings.attachResume}
                onChange={(event) => update({ attachResume: event.target.checked })} />
              Select my saved resume for new email drafts
            </label>
            <label className="field-label">Additional files
              <input type="file" multiple className="field-input" disabled={settings.files.length >= MAX_OUTREACH_FILES}
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  void addFiles(files);
                }} />
            </label>
            {settings.files.map(({ id, file }) => (
              <div key={id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 px-3 py-2">
                <span className="break-all text-sm">{file.name}</span>
                <button type="button" className="secondary-button" onClick={() => update({ files: settings.files.filter((entry) => entry.id !== id) })}>
                  Remove
                </button>
              </div>
            ))}
          </section>
        </fieldset>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button type="submit" className="primary-button" disabled={!ready || busy}>{busy ? 'Working…' : 'Save outreach settings'}</button>
          <p aria-live="polite" className={`text-sm ${feedback?.error ? 'text-red-800' : 'text-teal-800'}`}>{feedback?.text}</p>
        </div>
      </form>
    </main>
  );
}
