import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BriefcaseBusiness, FileText, GraduationCap, Pencil, Plus, X, type LucideIcon } from 'lucide-react';
import { defaultResume, newEducation, newWorkRole, profileWorkModes } from '../../../lib/profile';
import { WorkModeSchema, type Profile, type ProfileResume } from '../../../lib/schema';

type UpdateProfile = (update: (profile: Profile) => Profile) => void;
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Internship', 'Contract', 'Apprenticeship', 'Freelance', 'Volunteer'];
const MONTH_FORMAT = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });

function period(start: string, end: string, current = false): string {
  const format = (month: string) => MONTH_FORMAT.format(new Date(`${month}-01T00:00:00Z`));
  return [start && format(start), current ? 'Present' : end && format(end)].filter(Boolean).join(' – ');
}

function TextField({ label, value, onChange, type = 'text', placeholder, maxLength }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'month' | 'url';
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <label className="field-label">{label}
      <input className="field-input" type={type} value={value} data-filled={Boolean(value)}
        placeholder={placeholder} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function RecordList<T extends { id: string }>({ title, icon: Icon, addLabel, records, onAdd, onRemove, describe, children }: {
  title: string;
  icon: LucideIcon;
  addLabel: string;
  records: T[];
  onAdd: () => T;
  onRemove: (id: string) => void;
  describe: (record: T) => { title: string; subtitle?: string; meta?: string; badge?: string };
  children: (record: T) => ReactNode;
}) {
  const [added, setAdded] = useState<string>();
  const addedEntry = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    addedEntry.current?.scrollIntoView({ block: 'nearest' });
    addedEntry.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [added]);
  return (
    <section className="card profile-records">
      <header className="profile-records-heading">
        <h2><Icon size={18} strokeWidth={1.5} aria-hidden="true" />{title}</h2>
        <button type="button" className="secondary-button compact-button" onClick={() => setAdded(onAdd().id)}>
          <Plus size={15} strokeWidth={1.5} aria-hidden="true" />{addLabel}
        </button>
      </header>
      {records.length > 0 && (
        <ul className="profile-record-list">
          {records.map((record) => {
            const display = describe(record);
            return (
              <li key={record.id}>
                <details open={added === record.id} ref={added === record.id ? addedEntry : undefined}>
                  <summary className="profile-record-summary">
                    <span className="min-w-0">
                      <span className="block break-words font-semibold">{display.title}</span>
                      {display.subtitle && <span className="profile-record-meta">{display.subtitle}</span>}
                      {display.meta && <span className="profile-record-meta">{display.meta}</span>}
                    </span>
                    {display.badge && <span className="source-chip" data-source="rules">{display.badge}</span>}
                    <Pencil className="profile-record-edit" size={15} strokeWidth={1.5} aria-hidden="true" />
                  </summary>
                  <div className="profile-record-fields">
                    {children(record)}
                    <button type="button" className="secondary-button compact-button justify-self-start"
                      aria-label={`Remove ${display.title}`} onClick={() => onRemove(record.id)}>Remove</button>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function EducationRecords({ profile, update }: { profile: Profile; update: UpdateProfile }) {
  return <RecordList title="Education" icon={GraduationCap} addLabel="Add education" records={profile.education}
    onAdd={() => {
      const entry = newEducation();
      update((current) => ({ ...current, education: [...current.education, entry] }));
      return entry;
    }}
    onRemove={(id) => update((current) => ({ ...current, education: current.education.filter((entry) => entry.id !== id) }))}
    describe={(entry) => ({
      title: entry.college || 'New education',
      subtitle: [entry.course, entry.degree, entry.specialization].filter(Boolean).join(' · '),
      meta: [period(entry.start, entry.end), entry.location].filter(Boolean).join(' · '),
    })}>
    {(entry) => {
      const field = (key: Exclude<keyof typeof entry, 'id'>) => (value: string) =>
        update((current) => ({ ...current, education: current.education.map((row) => row.id === entry.id ? { ...row, [key]: value } : row) }));
      return <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="University / college" value={entry.college} onChange={field('college')} />
        <TextField label="Location" value={entry.location} onChange={field('location')} />
        <TextField label="Course" value={entry.course} onChange={field('course')} />
        <TextField label="Branch / specialization" value={entry.specialization} onChange={field('specialization')} />
        <TextField label="Degree" value={entry.degree} onChange={field('degree')} />
        <span className="hidden sm:block" />
        <TextField label="Start of course" type="month" value={entry.start} onChange={field('start')} />
        <TextField label="End of course" type="month" value={entry.end} onChange={field('end')} />
      </div>;
    }}
  </RecordList>;
}

export function WorkRecords({ profile, update }: { profile: Profile; update: UpdateProfile }) {
  return <RecordList title="Work history" icon={BriefcaseBusiness} addLabel="Add a role" records={profile.workHistory}
    onAdd={() => {
      const entry = newWorkRole();
      update((current) => ({ ...current, workHistory: [...current.workHistory, entry] }));
      return entry;
    }}
    onRemove={(id) => update((current) => ({ ...current, workHistory: current.workHistory.filter((entry) => entry.id !== id) }))}
    describe={(entry) => ({
      title: entry.title || 'New role',
      subtitle: [entry.employer, entry.location].filter(Boolean).join(' · '),
      meta: [period(entry.start, entry.end, entry.current), entry.employmentType].filter(Boolean).join(' · '),
    })}>
    {(entry) => {
      const patch = (changes: Partial<typeof entry>) =>
        update((current) => ({ ...current, workHistory: current.workHistory.map((row) => row.id === entry.id ? { ...row, ...changes } : row) }));
      const field = (key: 'title' | 'employer' | 'location' | 'start' | 'end' | 'salary') => (value: string) => patch({ [key]: value });
      return <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Job title" value={entry.title} onChange={field('title')} />
        <TextField label="Employer" value={entry.employer} onChange={field('employer')} />
        <TextField label="Location" value={entry.location} onChange={field('location')} />
        <label className="field-label">Employment type
          <select className="field-input" value={entry.employmentType} data-filled={Boolean(entry.employmentType)}
            onChange={(event) => patch({ employmentType: event.target.value })}>
            <option value="">Select type</option>
            {EMPLOYMENT_TYPES.map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <TextField label="Start month and year" type="month" value={entry.start} onChange={field('start')} />
        {!entry.current && <TextField label="End month and year" type="month" value={entry.end} onChange={field('end')} />}
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" checked={entry.current} onChange={(event) => patch({ current: event.target.checked })} />
          I currently work here
        </label>
        <TextField label="Salary" value={entry.salary} onChange={field('salary')} placeholder="Include currency and pay period" />
        <label className="field-label sm:col-span-2">Description
          <textarea className="field-input" rows={3} value={entry.description} data-filled={Boolean(entry.description)}
            onChange={(event) => patch({ description: event.target.value })} />
        </label>
      </div>;
    }}
  </RecordList>;
}

export function ResumeRecords({ profile, update, onFile }: {
  profile: Profile;
  update: UpdateProfile;
  onFile: (id: string, file: File) => void;
}) {
  const active = defaultResume(profile)?.id;
  return <RecordList title="Resumes" icon={FileText} addLabel="Add resume" records={profile.resumes}
    onAdd={() => {
      const entry: ProfileResume = { id: crypto.randomUUID(), name: '', url: '', text: '' };
      update((current) => ({ ...current, resumes: [...current.resumes, entry] }));
      return entry;
    }}
    onRemove={(id) => update((current) => ({
      ...current,
      resumes: current.resumes.filter((entry) => entry.id !== id),
      defaultResumeId: current.defaultResumeId === id ? undefined : current.defaultResumeId,
    }))}
    describe={(entry) => ({
      title: entry.name || 'New resume',
      subtitle: entry.file?.name ?? entry.url,
      badge: active === entry.id ? 'Default' : undefined,
    })}>
    {(entry) => {
      const patch = (changes: Partial<ProfileResume>) =>
        update((current) => ({ ...current, resumes: current.resumes.map((row) => row.id === entry.id ? { ...row, ...changes } : row) }));
      return <>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Resume name" value={entry.name} maxLength={120} placeholder="e.g. Software engineering" onChange={(name) => patch({ name })} />
          <TextField label="Resume URL" type="url" value={entry.url} placeholder="https://" onChange={(url) => patch({ url })} />
        </div>
        <label className="field-label">Resume file
          <input type="file" accept=".pdf,.doc,.docx,.rtf,.txt" className="field-input file-input"
            onChange={({ currentTarget }) => {
              const file = currentTarget.files?.[0];
              currentTarget.value = '';
              if (file) onFile(entry.id, file);
            }} />
        </label>
        {entry.file && <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="break-all">{entry.file.name}</span>
          <button type="button" className="secondary-button compact-button" onClick={() => patch({ file: undefined })}>Remove file</button>
        </p>}
        <label className="field-label">Resume text for AI drafting
          <textarea className="field-input" rows={5} value={entry.text} data-filled={Boolean(entry.text)}
            onChange={(event) => patch({ text: event.target.value })} />
        </label>
        {active !== entry.id && <button type="button" className="secondary-button compact-button justify-self-start"
          onClick={() => update((current) => ({ ...current, defaultResumeId: entry.id }))}>Set as default</button>}
      </>;
    }}
  </RecordList>;
}

export function WorkPreferences({ profile, update }: { profile: Profile; update: UpdateProfile }) {
  const [skillInput, setSkillInput] = useState('');
  const skills = profile.details.skills?.split(/[,;\n]/).map((skill) => skill.trim()).filter(Boolean) ?? [];
  const modes = profileWorkModes(profile);
  function saveSkills(next: string[]) {
    update((current) => ({ ...current, details: { ...current.details, skills: next.join(', ') } }));
  }
  function addSkills() {
    const next = new Map(skills.map((skill) => [skill.toLowerCase(), skill]));
    for (const value of skillInput.split(/[,;\n]/)) {
      const skill = value.trim();
      if (skill && !next.has(skill.toLowerCase())) next.set(skill.toLowerCase(), skill);
    }
    saveSkills([...next.values()]);
    setSkillInput('');
  }
  return (
    <section className="card grid gap-4 p-5">
      <h2>Skills and work preferences</h2>
      <div>
        <label className="field-label" htmlFor="new-skill">Skills</label>
        {skills.length > 0 && <ul className="profile-skills">
          {skills.map((skill, index) => <li key={`${skill}-${index}`} className="source-chip" data-source="rules">
            {skill}
            <button type="button" aria-label={`Remove skill ${skill}`} onClick={() => saveSkills(skills.filter((_, item) => item !== index))}>
              <X size={13} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </li>)}
        </ul>}
        <div className="flex items-end gap-2">
          <input id="new-skill" className="field-input" value={skillInput} placeholder="Add a skill"
            onChange={(event) => setSkillInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                addSkills();
              }
            }} />
          <button type="button" className="secondary-button flex-none" disabled={!skillInput.trim()} onClick={addSkills}>Add skill</button>
        </div>
      </div>
      <fieldset>
        <legend className="field-label">Ways of working that are fine</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WorkModeSchema.options.map((mode) => (
            <label key={mode} className="work-mode-choice">
              <input type="checkbox" checked={modes.includes(mode)} onChange={(event) => {
                const checked = event.target.checked;
                update((current) => {
                  const selected = profileWorkModes(current);
                  return { ...current, workModes: checked ? [...selected, mode] : selected.filter((item) => item !== mode) };
                });
              }} />
              {mode}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field-label">Moving for a job
        <select className="field-input" value={profile.relocation ?? ''}
          onChange={(event) => {
            const relocation = event.target.value as Profile['relocation'] | '';
            update((current) => ({ ...current, relocation: relocation || undefined }));
          }}>
          <option value="">Use saved relocation answer</option>
          <option value="anywhere">Open to moving</option>
          <option value="cities">Only to selected cities</option>
          <option value="no">Staying put</option>
        </select>
      </label>
      {profile.relocation === 'cities' && <TextField label="Cities you would move to" value={profile.relocationCities}
        onChange={(relocationCities) => update((current) => ({ ...current, relocationCities }))} />}
    </section>
  );
}
