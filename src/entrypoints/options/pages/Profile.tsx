import { useEffect, useState, type FormEvent } from 'react';
import { normalizeLabel, yesNo } from '../../../lib/normalize';
import { readFileAsBase64 } from '../../../lib/files';
import { PROFILE_GROUPS, type ProfileKey } from '../../../lib/profile-keys';
import { latestFirst } from '../../../lib/profile';
import { EMPTY_PROFILE, MAX_RESUME_BYTES, ProfileSchema, type Profile } from '../../../lib/schema';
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
const STRUCTURED_FIELDS = new Set<ProfileKey>([
  'school', 'degree', 'program', 'major', 'schoolLocation', 'educationStartMonthYear', 'educationEndMonthYear',
  'currentTitle', 'currentEmployer', 'previousTitle', 'previousEmployer', 'resumeUrl', 'skills', 'workMode', 'relocationCities',
]);

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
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

    const education = latestFirst(profile.education.filter(({ id: _id, ...entry }) => Object.values(entry).some((value) => value.trim())));
    const workHistory = latestFirst(profile.workHistory.filter(({ id: _id, current, ...entry }) =>
      current || Object.values(entry).some((value) => value.trim())));
    if (education.some(({ start, end }) => start && end && start > end) ||
        workHistory.some(({ start, end, current }) => !current && start && end && start > end)) {
      setError('An end month must be on or after the start month.');
      return;
    }
    const resumes = profile.resumes.filter(({ name, url, text, file }) => name.trim() || url.trim() || text.trim() || file)
      .map((resume) => ({ ...resume, url: resume.url.trim() }));
    if (resumes.some(({ name }) => !name.trim())) {
      setError('Give each resume a name.');
      return;
    }
    const parsed = ProfileSchema.safeParse({
      ...profile,
      education,
      workHistory,
      resumes,
      defaultResumeId: resumes.some(({ id }) => id === profile.defaultResumeId) ? profile.defaultResumeId : resumes[0]?.id,
      answers: populated,
    });
    if (!parsed.success) {
      setError('Review the dates and make sure resume links start with http:// or https://.');
      return;
    }
    setSaving(true);
    try {
      await saveProfile(parsed.data);
      setProfile(parsed.data);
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
        <fieldset disabled={!ready || saving || readingFile} className="space-y-4">
          {PROFILE_GROUPS.map((group) => {
            const fields = group.fields.filter(({ key }) => !STRUCTURED_FIELDS.has(key));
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
