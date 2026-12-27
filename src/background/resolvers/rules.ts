import { compactText, degreeLevel, matchProfileOption, matchingIndex, normalizeLabel, yesNo } from '../../lib/normalize';
import { phoneDetails } from '../../lib/phone';
import { PROFILE_FIELDS, type ProfileKey } from '../../lib/profile-keys';
import { defaultResume, latestFirst } from '../../lib/profile';
import type { Field, Profile, Resolution } from '../../lib/schema';

const RULE_CONFIDENCE = 1;
const RESUME_LABEL = /^(?:(?:upload|attach) (?:your )?)?(?:resume|cv|curriculum vitae)(?: (?:cv|resume|file|upload|attachment))*$/;
const REVIEW_LABEL = /\b(?:electronic signature|digital signature|e signature|sign here|i agree|i certify|i attest|i acknowledge|consent to a background check|privacy policy consent)\b/;
const DEFINITION_BY_KEY = new Map(PROFILE_FIELDS.map((definition) => [definition.key, definition]));

const profilesByLabel = new Map<string, ProfileKey | undefined>();
for (const { key, label, aliases } of PROFILE_FIELDS) {
  for (const alias of [label, ...aliases]) {
    const normalized = normalizeLabel(alias);
    if (!profilesByLabel.has(normalized)) profilesByLabel.set(normalized, key);
    else if (profilesByLabel.get(normalized) !== key) profilesByLabel.set(normalized, undefined);
  }
}
const profilesByAutocomplete = new Map(
  PROFILE_FIELDS.flatMap(({ key, autocomplete }) =>
    (autocomplete ?? []).map((token) => [token, key] as const)),
);

function keyFor(field: Field, label: string): ProfileKey | undefined {
  const tokens = field.autocomplete?.toLowerCase().split(/\s+/) ?? [];
  if (tokens.some((token) => ['username', 'current-password', 'new-password', 'one-time-code'].includes(token))) {
    return;
  }

  if (field.phonePart === 'mobile-country-code') return 'mobileCountryCode';
  if (field.phonePart === 'country-code') return 'phoneCountryCode';
  if (label === 'country code') {
    if (tokens.includes('tel-country-code')) return 'phoneCountryCode';
    if (tokens.includes('country') || /\baddress\b/i.test(field.section ?? '')) return 'countryCode';
  }
  if (label === 'country' && tokens.includes('country')) return 'countryCode';
  if (label === 'address' && tokens.includes('street-address')) return 'addressLine1';

  // Specific visible labels such as LinkedIn take precedence over generic autocomplete=url.
  const labelKey = profilesByLabel.get(label);
  if (labelKey) return labelKey;
  if (/^(?:are you (?:currently )?(?:legally )?(?:eligible|authori[sz]ed) to work|do you have (?:the )?(?:legal )?right to work)\b/.test(label)) {
    return 'workAuthorization';
  }
  if (/^(?:will|do|would) you\b.*\b(?:require|need)\b.*\bsponsorship\b/.test(label)) return 'requiresSponsorship';
  for (const token of tokens) {
    const key = profilesByAutocomplete.get(token);
    if (key) return key;
  }
}

export function isManualProfileField(field: Field): boolean {
  const label = normalizeLabel(field.label);
  if (REVIEW_LABEL.test(label)) return true;
  const key = keyFor(field, label);
  return key !== undefined && DEFINITION_BY_KEY.get(key)?.manualOnly === true;
}

export function isLocalProfileField(field: Field): boolean {
  const key = keyFor(field, normalizeLabel(field.label));
  return key !== undefined && DEFINITION_BY_KEY.get(key)?.localOnly === true;
}

export function profileValue(profile: Profile, key: ProfileKey): string {
  const details = profile.details;
  if (key === 'resumeUrl') return defaultResume(profile)?.url || details.resumeUrl || '';
  if (key === 'workMode' && profile.workModes) return profile.workModes.join(', ');
  if (key === 'willingToRelocate' && profile.relocation) return profile.relocation === 'no' ? 'No' : 'Yes';
  if (key === 'relocationCities') return profile.relocation === 'cities' ? profile.relocationCities : '';
  const saved = details[key];
  if (saved) return saved;
  switch (key) {
    case 'name':
    case 'fullName': {
      const combinedName = details.firstName && details.lastName
        ? [details.firstName, details.middleName, details.lastName].filter(Boolean).join(' ') : '';
      return key === 'name' ? details.fullName || combinedName : combinedName || details.name || '';
    }
    case 'middleInitial':
      return Array.from(details.middleName ?? '')[0] ?? '';
    case 'phone':
      return details.mobilePhone ?? '';
    case 'mobilePhone':
      return details.phone ?? '';
    case 'phoneType':
      return 'Mobile';
    case 'phoneCountryCode':
    case 'mobileCountryCode':
      return phoneDetails(profile, key === 'mobileCountryCode').country.code;
    case 'school':
      return latestFirst(profile.education)[0]?.college ?? '';
    case 'degree': {
      const education = latestFirst(profile.education)[0];
      return education?.degree || (education?.course && degreeLevel(education.course) ? education.course : '');
    }
    case 'program':
      return latestFirst(profile.education)[0]?.course ?? '';
    case 'major':
      return latestFirst(profile.education)[0]?.specialization ?? '';
    case 'schoolLocation':
      return latestFirst(profile.education)[0]?.location || [details.schoolCity, details.schoolState, details.schoolCountry].filter(Boolean).join(', ');
    case 'educationStartMonthYear':
      return latestFirst(profile.education)[0]?.start ?? '';
    case 'educationEndMonthYear':
      return latestFirst(profile.education)[0]?.end ?? '';
    case 'educationStartYear':
      return (profileValue(profile, 'educationStartMonthYear') || details.educationStartDate || '').slice(0, 4);
    case 'graduationYear':
      return (profileValue(profile, 'educationEndMonthYear') || details.passoutYear || details.graduationMonthYear || details.graduationDate || '').slice(0, 4);
    case 'passoutYear':
      return profileValue(profile, 'graduationYear');
    case 'graduationMonthYear':
      return profileValue(profile, 'educationEndMonthYear') || details.graduationDate?.slice(0, 7) || '';
    case 'graduationMonth':
      return profileValue(profile, 'graduationMonthYear').slice(5, 7).replace(/^0/, '');
    case 'currentTitle':
    case 'currentEmployer':
    case 'previousTitle':
    case 'previousEmployer': {
      const role = latestFirst(profile.workHistory).find(({ current }) => current === key.startsWith('current'));
      return (key.endsWith('Title') ? role?.title : role?.employer) ?? '';
    }
    case 'birthYear':
      return details.dateOfBirth?.slice(0, 4) ?? '';
    case 'birthMonth':
      return details.dateOfBirth?.match(/^\d{4}-([01]\d)-\d{2}$/)?.[1]?.replace(/^0/, '') ?? '';
    case 'birthDay':
      return details.dateOfBirth?.match(/^\d{4}-\d{2}-([0-3]\d)$/)?.[1]?.replace(/^0/, '') ?? '';
    case 'fullAddress':
      return details.addressLine1
        ? [details.addressLine1, details.addressLine2, details.addressLine3, details.city, details.region, details.postalCode, details.country || details.countryCode]
          .filter(Boolean).join('\n')
        : '';
    case 'currentLocation':
      return [details.city, details.region, details.country].filter(Boolean).join(', ');
    default:
      return '';
  }
}

function compatible(field: Field, answer: string): boolean {
  if ((field.type === 'text' || field.type === 'textarea') &&
      field.maxLength !== undefined && answer.length > field.maxLength) return false;
  if (field.type === 'checkbox' && !field.options?.length) {
    return /^(?:yes|no|true|false|on|off|checked|unchecked|0|1)$/.test(normalizeLabel(answer));
  }
  if (!field.options?.length) return field.type !== 'radio' && field.type !== 'select';
  return matchingIndex(field.options, answer) >= 0 ||
    matchingIndex(field.optionValues ?? [], answer) >= 0;
}

export function resolveProfileKey(
  field: Field,
  profile: Profile,
  key: ProfileKey,
  source: 'cache' | 'rules' | 'embedding',
  confidence = RULE_CONFIDENCE,
): Resolution | undefined {
  if (field.occupied || field.type === 'file' ||
      DEFINITION_BY_KEY.get(key)?.manualOnly || isManualProfileField(field) ||
      /\b(?:username|current-password|new-password|one-time-code)\b/i.test(field.autocomplete ?? '')) return;
  if (field.phonePart && keyFor(field, normalizeLabel(field.label)) !== key) return;
  let value = profileValue(profile, key);
  let phoneCountry: Resolution['phoneCountry'];
  if (key === 'workMode' && field.options?.length && profile.workModes?.length) {
    const modes = profile.workModes.map((mode) => {
      const aliases = mode === 'On-site' ? [mode, 'Onsite'] : [mode];
      for (const alias of aliases) {
        const position = matchingIndex(field.options ?? [], alias);
        if (position >= 0) return field.options?.[position];
        const valueIndex = matchingIndex(field.optionValues ?? [], alias);
        if (valueIndex >= 0) return field.options?.[valueIndex];
      }
    });
    if (modes.some((mode) => !mode)) return;
    if (field.multiple) return { fieldId: field.id, value: modes.filter((mode) => mode !== undefined), source, confidence, profileKey: key };
    if (modes.length !== 1) return;
    value = modes[0] ?? '';
  }
  if (key === 'countryCode' || key === 'country') {
    const alternate = profileValue(profile, key === 'countryCode' ? 'country' : 'countryCode');
    if (field.options?.length && (!value || !compatible(field, value))) value = alternate;
  }
  if (key === 'addressLine1') {
    if (field.autocomplete?.split(/\s+/).includes('street-address')) {
      value = [value, profile.details.addressLine2, profile.details.addressLine3].filter(Boolean).join('\n');
    } else if (!value && normalizeLabel(field.label) === 'address') {
      value = profileValue(profile, 'fullAddress');
    }
  }
  if (key === 'phoneCountryCode' || key === 'mobileCountryCode') {
    phoneCountry = phoneDetails(profile, key === 'mobileCountryCode').country;
    value = phoneCountry.code;
    if (field.options?.length || field.type === 'custom-select') value ||= phoneCountry.name || phoneCountry.iso;
    if (field.inputType === 'number') value = value.replace(/^\+/, '');
  }
  if (key === 'phone' || key === 'mobilePhone') {
    const { raw, parsed } = phoneDetails(profile, key === 'mobilePhone');
    const national = field.phonePart === 'national-number' || field.autocomplete?.split(/\s+/).includes('tel-national');
    if (parsed) value = !national && /^\s*(?:\+|00)/.test(raw) && field.inputType !== 'number'
      ? parsed.number : parsed.nationalNumber;
  }
  if (key === 'workAuthorization' || key === 'requiresSponsorship') {
    value = yesNo(value) ?? value;
  }
  if (field.options?.length && value) {
    const match = matchProfileOption(field.options, field.optionValues ?? [], value, key, phoneCountry);
    value = field.options[match] ?? value;
  }
  if (field.type === 'text') value = compactText(value.replace(/\r?\n/g, key === 'fullAddress' || key === 'addressLine1' || key === 'permanentAddress' ? ', ' : ' '));
  if (field.inputType === 'date' && /^\d{4}-\d{2}$/.test(value)) return;
  if (!value || !compatible(field, value)) return;
  return { fieldId: field.id, value, source, confidence, profileKey: key, phoneCountry };
}

export function resolveWithRules(field: Field, profile: Profile): Resolution | undefined {
  if (field.occupied || isManualProfileField(field)) return;
  const label = normalizeLabel(field.label);
  if (field.type === 'file') {
    const file = defaultResume(profile)?.file;
    if (!file || !RESUME_LABEL.test(label)) return;
    return { fieldId: field.id, value: file.name, source: 'rules', confidence: RULE_CONFIDENCE };
  }

  const matchingAnswers = label ? profile.answers.filter((entry) => normalizeLabel(entry.label) === label) : [];
  if (matchingAnswers.length > 1) return;

  const saved = matchingAnswers[0]?.answer;
  if (saved) {
    return compatible(field, saved)
      ? { fieldId: field.id, value: saved, source: 'rules', confidence: RULE_CONFIDENCE }
      : undefined;
  }
  const key = keyFor(field, label);
  return key ? resolveProfileKey(field, profile, key, 'rules') : undefined;
}
