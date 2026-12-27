import { z } from 'zod';
import { PROFILE_FIELDS, STRUCTURED_PROFILE_KEYS } from './profile-keys';
import { migrateProfile, newEducation, newResume, newWorkRole, prepareProfile } from './profile';
import {
  EducationSchema, MAX_RESUME_BYTES, ProfileResumeSchema, ProfileSchema, ResumeFileSchema, WorkRoleSchema, type Profile,
} from './schema';

const FORMAT = 'autoapplyagent-profile';
const VERSION = 1;
const Envelope = z.object({ format: z.literal(FORMAT), version: z.literal(VERSION), profile: z.unknown() });
const ImportedResumeFile = ResumeFileSchema.extend({
  base64: ResumeFileSchema.shape.base64.and(z.base64()).refine((value) => {
    const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
    return value.length * 3 / 4 - padding <= MAX_RESUME_BYTES;
  }, 'Each resume file must be at most 5 MB.'),
});
const ImportedProfile = ProfileSchema.extend({
  details: ProfileSchema.shape.details.default({}),
  answers: z.array(z.object({ label: z.string().default(''), answer: z.string().default('') }).strict()).default([]),
  resumeFile: ImportedResumeFile.optional(),
  education: z.array(EducationSchema.partial().strict()).default([])
    .transform((entries) => entries.map((entry) => ({ ...newEducation(), ...entry }))),
  workHistory: z.array(WorkRoleSchema.partial().strict()).default([])
    .transform((entries) => entries.map((entry) => ({ ...newWorkRole(), ...entry }))),
  resumes: z.array(ProfileResumeSchema.extend({
    name: z.string().trim().max(120),
    url: z.string().trim(),
    file: ImportedResumeFile.nullish().transform((file) => file ?? undefined),
  }).partial().strict()).default([])
    .transform((entries) => entries.map((entry) => ({ ...newResume(), ...entry }))),
  relocation: ProfileSchema.shape.relocation.or(z.literal('').transform(() => undefined)),
}).strict();

function jsonFor(profile: object): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, profile }, null, 2) + '\n';
}

export function exportProfileJson(profile: Profile): string {
  return jsonFor(prepareProfile(profile));
}

export function profileJsonTemplate(): string {
  const { id: _educationId, ...education } = newEducation();
  const { id: _workId, ...work } = newWorkRole();
  const { id: _resumeId, ...resume } = newResume();
  return jsonFor({
    details: Object.fromEntries(PROFILE_FIELDS
      .filter(({ key }) => !STRUCTURED_PROFILE_KEYS.has(key) || key === 'skills')
      .map(({ key }) => [key, ''])),
    education: [education],
    workHistory: [work],
    resumes: [{ ...resume, file: null }],
    workModes: [],
    relocation: '',
    relocationCities: '',
    projectsText: '',
    answers: [{ label: '', answer: '' }],
  });
}

export function importProfileJson(text: string): Profile {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file contains invalid JSON. Check the file and try again.');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Object.keys(raw).length) {
    throw new Error('Choose an AutoApplyAgent profile JSON file.');
  }

  let data: unknown = raw;
  if ('format' in raw || 'version' in raw) {
    const file = Envelope.safeParse(raw);
    if (!file.success) throw new Error('This profile JSON format or version is unsupported.');
    data = file.data.profile;
  }
  const result = ImportedProfile.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const location = issue?.path.join('.') || 'profile';
    throw new Error(`Invalid profile JSON at ${location}. ${issue?.message ?? ''}`.trim());
  }
  return migrateProfile(prepareProfile(result.data));
}
