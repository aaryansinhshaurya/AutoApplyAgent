import { normalizeLabel } from './normalize';
import { ProfileSchema, WorkModeSchema, type Education, type Profile, type ProfileResume, type WorkRole } from './schema';

export function latestFirst<T extends { start: string }>(entries: readonly T[]): T[] {
  return [...entries].sort((left, right) => right.start.localeCompare(left.start));
}

export function defaultResume(profile: Profile): ProfileResume | undefined {
  return profile.resumes.find(({ id }) => id === profile.defaultResumeId) ?? profile.resumes[0];
}

export function resumeAttachmentId(id: string): string {
  return `resume:${id}`;
}

export function profileWorkModes(profile: Profile): NonNullable<Profile['workModes']> {
  if (profile.workModes) return profile.workModes;
  const old = profile.details.workMode?.toLowerCase().replace(/on[\s-]?site/g, 'on-site') ?? '';
  return WorkModeSchema.options.filter((label) => new RegExp(`\\b${label.toLowerCase()}\\b`).test(old));
}

export function newEducation(): Education {
  return { id: crypto.randomUUID(), college: '', course: '', degree: '', specialization: '', start: '', end: '', location: '' };
}

export function newWorkRole(): WorkRole {
  return {
    id: crypto.randomUUID(), title: '', employer: '', employmentType: '', location: '',
    start: '', end: '', current: false, salary: '', description: '',
  };
}

export function newResume(): ProfileResume {
  return { id: crypto.randomUUID(), name: '', url: '', text: '' };
}

export function prepareProfile(profile: Profile): Profile {
  const answers = profile.answers.map(({ label, answer }) => ({ label: label.trim(), answer: answer.trim() }))
    .filter(({ label, answer }) => label || answer);
  if (answers.some(({ label, answer }) => !normalizeLabel(label) || !answer)) {
    throw new Error('Each saved answer needs a field label and an answer.');
  }
  if (new Set(answers.map(({ label }) => normalizeLabel(label))).size !== answers.length) {
    throw new Error('Give each saved answer a different field label.');
  }

  const education = latestFirst(profile.education.filter(({ id: _id, ...entry }) =>
    Object.values(entry).some((value) => value.trim())));
  const workHistory = latestFirst(profile.workHistory.filter(({ id: _id, current, ...entry }) =>
    current || Object.values(entry).some((value) => value.trim())));
  if (education.some(({ start, end }) => start && end && start > end) ||
      workHistory.some(({ start, end, current }) => !current && start && end && start > end)) {
    throw new Error('An end month must be on or after the start month.');
  }

  const resumes = profile.resumes.filter(({ name, url, text, file }) => name.trim() || url.trim() || text.trim() || file)
    .map((resume) => ({ ...resume, url: resume.url.trim() }));
  if (resumes.some(({ name }) => !name.trim())) {
    throw new Error('Give each resume a name.');
  }
  for (const [name, records] of Object.entries({ education, workHistory, resumes })) {
    if (new Set(records.map(({ id }) => id)).size !== records.length) {
      throw new Error(`Each ${name} entry needs a unique ID. Omit the ID to create a new entry.`);
    }
  }

  const parsed = ProfileSchema.safeParse({
    ...profile,
    education,
    workHistory,
    resumes,
    defaultResumeId: resumes.some(({ id }) => id === profile.defaultResumeId) ? profile.defaultResumeId : resumes[0]?.id,
    answers,
  });
  if (!parsed.success) {
    throw new Error('Review the dates and make sure resume links start with http:// or https://.');
  }
  return parsed.data;
}

// Fixed UUIDs keep migrated records stable across reads until the profile is saved.
const LEGACY_EDUCATION = '00000000-0000-4000-8000-000000000001';
const LEGACY_CURRENT_ROLE = '00000000-0000-4000-8000-000000000002';
const LEGACY_PREVIOUS_ROLE = '00000000-0000-4000-8000-000000000003';
const LEGACY_RESUME = '00000000-0000-4000-8000-000000000004';

function monthOf(value?: string): string {
  return value?.match(/^\d{4}-(?:0[1-9]|1[0-2])(?=-|$)/)?.[0] ?? '';
}

export function migrateProfile(profile: Profile): Profile {
  const details = { ...profile.details };
  const education = [...profile.education];
  const workHistory = [...profile.workHistory];
  const resumes = [...profile.resumes];

  if (!education.length && (details.school || details.degree || details.program || details.major)) {
    education.push({
      id: LEGACY_EDUCATION,
      college: details.school ?? '',
      degree: details.degree ?? '',
      course: details.program ?? '',
      specialization: details.major ?? '',
      start: monthOf(details.educationStartDate),
      end: monthOf(details.graduationDate) || monthOf(details.graduationMonthYear),
      location: [details.schoolCity, details.schoolState, details.schoolCountry].filter(Boolean).join(', '),
    });
    delete details.school;
    delete details.degree;
    delete details.program;
    delete details.major;
  }
  if (!workHistory.length) {
    const extras = { employmentType: '', location: '', start: '', end: '', salary: '', description: '' };
    if (details.currentTitle || details.currentEmployer) {
      workHistory.push({ ...extras, id: LEGACY_CURRENT_ROLE, title: details.currentTitle ?? '', employer: details.currentEmployer ?? '', current: true });
      delete details.currentTitle;
      delete details.currentEmployer;
    }
    if (details.previousTitle || details.previousEmployer) {
      workHistory.push({ ...extras, id: LEGACY_PREVIOUS_ROLE, title: details.previousTitle ?? '', employer: details.previousEmployer ?? '', current: false });
      delete details.previousTitle;
      delete details.previousEmployer;
    }
  }
  if (!resumes.length && (profile.resumeFile || profile.resumeText.trim())) {
    resumes.push({
      id: LEGACY_RESUME, name: 'My resume', url: '', text: profile.resumeText, file: profile.resumeFile,
    });
  }
  return { ...profile, details, education, workHistory, resumes, resumeFile: undefined, resumeText: '' };
}

export function resumeEvidence(profile: Profile): string {
  const roles = latestFirst(profile.workHistory).map(({ title, employer, employmentType, location, start, end, current, description }) =>
    [title, employer, employmentType, location, [start, current ? 'Present' : end].filter(Boolean).join(' to '), description].filter(Boolean).join(' · '));
  const studies = latestFirst(profile.education).map(({ college, degree, course, specialization, start, end, location }) =>
    [college, degree, course, specialization, [start, end].filter(Boolean).join(' to '), location].filter(Boolean).join(' · '));
  return [defaultResume(profile)?.text, ...roles, ...studies, profile.details.skills && `Skills: ${profile.details.skills}`].filter(Boolean).join('\n\n');
}
