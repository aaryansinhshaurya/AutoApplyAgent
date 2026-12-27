import { useEffect, useRef, useState, type FormEvent } from 'react';
import { yesNo } from '../../../lib/normalize';
import { readFileAsBase64 } from '../../../lib/files';
import { PROFILE_GROUPS, STRUCTURED_PROFILE_KEYS, type ProfileKey } from '../../../lib/profile-keys';
import { latestFirst, prepareProfile } from '../../../lib/profile';
import { exportProfileJson, importProfileJson, profileJsonTemplate } from '../../../lib/profile-json';
import { EMPTY_PROFILE, MAX_RESUME_BYTES, type Profile } from '../../../lib/schema';
import { loadProfile, saveProfile } from '../../../lib/storage';
import { EducationRecords, ResumeRecords, WorkPreferences, WorkRecords } from './ProfileRecords';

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

function downloadJson(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [readingJson, setReadingJson] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const jsonInput = useRef<HTMLInputElement>(null);
  const busy = saving || readingFile || readingJson;

  useEffect(() => {
    void loadProfile().then((stored) => {
      setProfile({ ...stored, education: latestFirst(stored.education), workHistory: latestFirst(stored.workHistory) });
      setAnswers(stored.answers.map((answer) => ({ ...answer, id: crypto.randomUUID() })));
      setReady(true);
    }, () => setError('The saved profile could not be loaded. Reopen this page and try again.'));
  }, []);

  function updateProfile(update: (profile: Profile) => Profile) {
    setStatus('');
    setError('');
    setProfile(update);
  }

  function updateDetail(key: ProfileKey, value: string) {
    updateProfile((current) => ({ ...current, details: { ...current.details, [key]: value } }));
  }

  function updateAnswer(id: string, key: 'label' | 'answer', value: string) {
    setStatus('');
    setAnswers((rows) => rows.map((row) => row.id === id ? { ...row, [key]: value } : row));
  }

  async function importJson(file: File) {
    if (!ready || busy) return;
    setReadingJson(true);
    setStatus('');
    setError('');
    try {
      const imported = importProfileJson(await file.text());
      setProfile(imported);
      setAnswers(imported.answers.map((answer) => ({ ...answer, id: crypto.randomUUID() })));
      setStatus('Profile loaded from JSON. Click Save profile to apply it.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The profile JSON could not be read.');
    } finally {
      setReadingJson(false);
    }
  }

  function exportJson() {
    setStatus('');
    setError('');
    try {
      downloadJson('autoapplyagent-profile.json', exportProfileJson({ ...profile, answers }));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The profile JSON could not be exported.');
    }
  }

  async function selectResume(id: string, file: File) {
    setStatus('');
    setError('');
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const mimeType = RESUME_TYPES[extension];
    if (!mimeType || file.size < 1 || file.size > MAX_RESUME_BYTES) {
      setError('Choose a nonempty PDF, DOC, DOCX, RTF, or TXT file up to 5 MB.');
      return;
    }
    setReadingFile(true);
    try {
      const base64 = await readFileAsBase64(file);
      setProfile((current) => ({
        ...current,
        resumes: current.resumes.map((entry) =>
          entry.id === id ? { ...entry, file: { name: file.name, type: mimeType, base64 } } : entry),
      }));
    } catch {
      setError('The resume file could not be read.');
    } finally {
      setReadingFile(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    setError('');
    setStatus('');
    let prepared: Profile;
    try {
      prepared = prepareProfile({ ...profile, answers });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The profile contains invalid details.');
      return;
    }
    setSaving(true);
    try {
      await saveProfile(prepared);
      setProfile(prepared);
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
            {error || status || (readingJson ? 'Reading profile JSON…' : readingFile ? 'Reading resume…' : !ready ? 'Loading profile…' : '')}
          </p>
          <button type="submit" className="primary-button" disabled={!ready || busy}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
        <fieldset disabled={!ready || busy} className="space-y-4">
          <section className="card space-y-3 p-4">
            <h2>Profile JSON</h2>
            <p className="text-sm text-slate-600">Import a file to populate this editor. Exports include your profile details and resume files.</p>
            <input
              ref={jsonInput}
              type="file"
              accept=".json,application/json"
              aria-label="Choose a profile JSON file"
              hidden
              onChange={({ currentTarget }) => {
                const file = currentTarget.files?.[0];
                currentTarget.value = '';
                if (file) void importJson(file);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="secondary-button compact-button" onClick={() => jsonInput.current?.click()}>Import JSON</button>
              <button type="button" className="secondary-button compact-button" onClick={exportJson}>Export JSON</button>
              <button type="button" className="secondary-button compact-button"
                onClick={() => downloadJson('autoapplyagent-profile-template.json', profileJsonTemplate())}>Download template</button>
            </div>
          </section>
          {PROFILE_GROUPS.map((group) => {
            const fields = group.fields.filter(({ key }) => !STRUCTURED_PROFILE_KEYS.has(key));
            const title = group.title === 'Education' ? 'Additional education details'
              : group.title === 'Experience' ? 'Additional experience details' : group.title;
            return (
              <div key={group.title} className="space-y-3">
                {group.title === 'Education' && <>
                  <WorkRecords profile={profile} update={updateProfile} />
                  <EducationRecords profile={profile} update={updateProfile} />
                  <WorkPreferences profile={profile} update={updateProfile} />
                  <ResumeRecords profile={profile} update={updateProfile} onFile={(id, file) => void selectResume(id, file)} />
                </>}
                <details className="card" open={group.title === 'Name' || group.title === 'Contact'}>
                  <summary className="disclosure-heading">
                    <span className="panel-title mr-auto">{title}</span>
                    <meter className="completion-meter" aria-label={`${title} fields filled`}
                      min={0} max={fields.length}
                      value={fields.filter(({ key }) => profile.details[key]?.trim()).length} />
                  </summary>
                  <div className="disclosure-content grid gap-4 sm:grid-cols-2">
                    {fields.map((field) => {
                      const saved = profile.details[field.key] ?? '';
                      const yesNoField = field.key === 'workAuthorization' || field.key === 'requiresSponsorship';
                      const answer = yesNoField ? yesNo(saved) : undefined;
                      return (
                      <label className={`field-label ${'multiline' in field ? 'sm:col-span-2' : ''}`} key={field.key}>
                        {field.label}
                        {'manualOnly' in field && (
                          <span className="ml-2 text-xs font-normal text-slate-600">Review on the application</span>
                        )}
                        {yesNoField ? (
                          <select className="field-input" data-filled={Boolean(saved)} value={answer ?? saved}
                            onChange={(event) => updateDetail(field.key, event.target.value)}>
                            <option value="">Select an answer</option>
                            {saved && !answer && <option value={saved}>{saved}</option>}
                            <option value="Yes">Yes</option>
                            <option value="No">No</option>
                          </select>
                        ) : 'multiline' in field
                          ? <textarea rows={3} className="field-input" data-filled={Boolean(profile.details[field.key]?.trim())}
                              value={profile.details[field.key] ?? ''}
                              onChange={(event) => updateDetail(field.key, event.target.value)} />
                          : <input type={'inputType' in field ? field.inputType : 'text'}
                              className="field-input" placeholder={FIELD_EXAMPLES[field.key]}
                              data-filled={Boolean(profile.details[field.key]?.trim())}
                              value={profile.details[field.key] ?? ''}
                              onChange={(event) => updateDetail(field.key, event.target.value)} />}
                      </label>
                      );
                    })}
                  </div>
                </details>
              </div>
            );
          })}

          <section className="card p-5">
            <h2>Project notes</h2>
            <label className="field-label">
              <span className="sr-only">Project notes</span>
              <textarea
                rows={5}
                className="field-input"
                data-filled={Boolean(profile.projectsText.trim())}
                value={profile.projectsText}
                placeholder="What you built, your role, what you learned, and the outcome"
                onChange={(event) => {
                  const projectsText = event.target.value;
                  updateProfile((current) => ({ ...current, projectsText }));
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
