import { useEffect, useRef, useState, type FormEvent } from 'react';
import { normalizeLabel } from '../../../lib/normalize';
import { readFileAsBase64 } from '../../../lib/files';
import { PROFILE_GROUPS, type ProfileKey } from '../../../lib/profile-keys';
import { EMPTY_PROFILE, MAX_RESUME_BYTES, type Profile } from '../../../lib/schema';
import { loadProfile, saveProfile } from '../../../lib/storage';

const RESUME_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  rtf: 'application/rtf',
  txt: 'text/plain',
};

const FIELD_EXAMPLES: Partial<Record<ProfileKey, string>> = {
  phoneCountryCode: '+91',
  mobileCountryCode: '+91',
  countryCode: 'IN',
};

type AnswerRow = Profile['answers'][number] & { id: string };

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadProfile().then((stored) => {
      setProfile(stored);
      setAnswers(stored.answers.map((answer) => ({ ...answer, id: crypto.randomUUID() })));
      setReady(true);
    }, () => setError('The saved profile could not be loaded. Reopen this page and try again.'));
  }, []);

  function updateDetail(key: ProfileKey, value: string) {
    setStatus('');
    setProfile((current) => ({ ...current, details: { ...current.details, [key]: value } }));
  }

  function updateAnswer(id: string, key: 'label' | 'answer', value: string) {
    setStatus('');
    setAnswers((rows) => rows.map((row) => row.id === id ? { ...row, [key]: value } : row));
  }

  async function selectResume(file?: File) {
    if (!file) return;
    setStatus('');
    setError('');
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const mimeType = RESUME_TYPES[extension];
    if (fileInput.current) fileInput.current.value = '';
    if (!mimeType || file.size < 1 || file.size > MAX_RESUME_BYTES) {
      setError('Choose a nonempty PDF, DOC, DOCX, RTF, or TXT file up to 5 MB.');
      return;
    }
    setReadingFile(true);
    try {
      const base64 = await readFileAsBase64(file);
      setProfile((current) => ({
        ...current,
        resumeFile: { name: file.name, type: mimeType, base64 },
      }));
    } catch {
      setError('The resume file could not be read.');
    } finally {
      setReadingFile(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || saving || readingFile) return;
    setError('');
    setStatus('');
    const populated = answers.map(({ label, answer }) => ({ label: label.trim(), answer: answer.trim() }))
      .filter(({ label, answer }) => label || answer);
    if (populated.some(({ label, answer }) => !normalizeLabel(label) || !answer)) {
      setError('Each saved answer needs a field label and an answer.');
      return;
    }
    if (new Set(populated.map(({ label }) => normalizeLabel(label))).size !== populated.length) {
      setError('Give each saved answer a different field label.');
      return;
    }

    setSaving(true);
    try {
      await saveProfile({ ...profile, answers: populated });
      setStatus('Profile saved');
    } catch {
      setError('Chrome could not save the profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="settings-page">
      <header className="page-heading">
        <h1>Your profile</h1>
        <p>Save the details you want to reuse across applications. Each section is optional.</p>
      </header>

      <form
        onSubmit={(event) => void submit(event)}
        onInvalid={(event) => {
          if (!(event.target instanceof HTMLElement)) return;
          const section = event.target.closest('details');
          if (section) section.open = true;
        }}
      >
        <div className="form-actions profile-actions">
          <p aria-live="polite" className="save-status" data-tone={error ? 'error' : status ? 'success' : undefined}>
            {error || status || (readingFile ? 'Reading resume…' : !ready ? 'Loading profile…' : '')}
          </p>
          <button type="submit" className="primary-button" disabled={!ready || saving || readingFile}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
        <fieldset disabled={!ready || saving} className="space-y-4">
          {PROFILE_GROUPS.map((group) => (
            <details key={group.title} className="card" open={group.title === 'Name' || group.title === 'Contact'}>
              <summary className="disclosure-heading">
                <span className="panel-title mr-auto">{group.title}</span>
                <meter className="completion-meter" aria-label={`${group.title} fields filled`}
                  min={0} max={group.fields.length}
                  value={group.fields.filter(({ key }) => profile.details[key]?.trim()).length} />
              </summary>
              <div className="disclosure-content grid gap-4 sm:grid-cols-2">
                {group.fields.map((field) => (
                  <label className={`field-label ${'multiline' in field ? 'sm:col-span-2' : ''}`} key={field.key}>
                    {field.label}
                    {'manualOnly' in field && (
                      <span className="ml-2 text-xs font-normal text-slate-600">Review on the application</span>
                    )}
                    {'multiline' in field
                      ? <textarea rows={3} className="field-input" data-filled={Boolean(profile.details[field.key]?.trim())}
                          value={profile.details[field.key] ?? ''}
                          onChange={(event) => updateDetail(field.key, event.target.value)} />
                      : <input type={'inputType' in field ? field.inputType : 'text'}
                          className="field-input" placeholder={FIELD_EXAMPLES[field.key]}
                          data-filled={Boolean(profile.details[field.key]?.trim())}
                          value={profile.details[field.key] ?? ''}
                          onChange={(event) => updateDetail(field.key, event.target.value)} />}
                  </label>
                ))}
              </div>
            </details>
          ))}

          <section className="card p-5">
            <h2 className="text-base font-semibold">Resume</h2>
            <label className="field-label mt-4">
              Resume file
              <input
                ref={fileInput}
                type="file"
                accept=".pdf,.doc,.docx,.rtf,.txt"
                disabled={readingFile}
                className="field-input file-input"
                data-filled={Boolean(profile.resumeFile)}
                onChange={(event) => void selectResume(event.target.files?.[0])}
              />
            </label>
            {profile.resumeFile && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-slate-700">
                <span className="break-all">{profile.resumeFile.name}</span>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setStatus('');
                    setProfile((current) => ({ ...current, resumeFile: undefined }));
                  }}
                >
                  Remove file
                </button>
              </div>
            )}
            <label className="field-label mt-4">
              Resume text
              <textarea
                rows={6}
                className="field-input"
                data-filled={Boolean(profile.resumeText.trim())}
                value={profile.resumeText}
                onChange={(event) => {
                  setStatus('');
                  setProfile((current) => ({ ...current, resumeText: event.target.value }));
                }}
              />
            </label>
            <label className="field-label mt-4">
              Project notes
              <textarea
                rows={5}
                className="field-input"
                data-filled={Boolean(profile.projectsText.trim())}
                value={profile.projectsText}
                placeholder="What you built, your role, what you learned, and the outcome"
                onChange={(event) => {
                  setStatus('');
                  setProfile((current) => ({ ...current, projectsText: event.target.value }));
                }}
              />
            </label>
            <p className="mt-2 text-sm text-slate-600">
              AI uses your resume text and project notes to draft answers about your experience.
            </p>
          </section>

          <section className="card p-5">
            <h2 className="text-base font-semibold">Saved answers</h2>
            <p className="mt-1 text-sm text-slate-600">
              {answers.length ? 'Use the field label as it appears on the application.' : 'No saved answers yet. Add the questions you keep getting asked.'}
            </p>
            {answers.map((item) => (
              <div key={item.id} className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <label className="field-label">
                  Field label
                  <input className="field-input" data-filled={Boolean(item.label.trim())}
                    value={item.label} onChange={(event) => updateAnswer(item.id, 'label', event.target.value)} />
                </label>
                <label className="field-label">
                  Answer
                  <textarea rows={1} className="field-input" data-filled={Boolean(item.answer.trim())}
                    value={item.answer} onChange={(event) => updateAnswer(item.id, 'answer', event.target.value)} />
                </label>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setStatus('');
                    setAnswers((rows) => rows.filter((row) => row.id !== item.id));
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              className="secondary-button mt-4"
              onClick={() => {
                setStatus('');
                setAnswers((rows) => [...rows, { id: crypto.randomUUID(), label: '', answer: '' }]);
              }}
            >
              Add answer
            </button>
          </section>
        </fieldset>

      </form>
    </main>
  );
}
