import { extractFields } from '../extract';
import { genericAdapter } from './generic';
import type { Adapter } from './types';

const names = new Map([
  ['name', 'Full name'],
  ['fullName', 'Full name'],
  ['email', 'Email'],
  ['phone', 'Phone number'],
  ['org', 'Current employer'],
  ['currentCompany', 'Current employer'],
  ['resume', 'Resume'],
  ['urls[LinkedIn]', 'LinkedIn URL'],
  ['urls[GitHub]', 'GitHub URL'],
  ['urls[Github]', 'GitHub URL'],
  ['urls[Portfolio]', 'Portfolio URL'],
  ['urls[Other Website]', 'Personal website'],
]);

export const leverAdapter: Adapter = {
  ...genericAdapter,
  name: 'lever',
  detect: (doc) => /^jobs(?:\.eu)?\.lever\.co$/i.test(doc.location.hostname) ||
    Boolean(doc.querySelector('form[action*="jobs.lever.co"][action*="/apply"]')),
  extract: (doc, frameId) => extractFields(doc, frameId, 'lever', {
    label: (control) => names.get(control.getAttribute('name') || control.id),
    fileAnchor: (input) => input.name === 'resume'
      ? input.closest<HTMLElement>('.application-field, .file-input, .application-question') ?? undefined
      : undefined,
  }),
};
