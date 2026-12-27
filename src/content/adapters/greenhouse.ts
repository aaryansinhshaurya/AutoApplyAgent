import { extractFields } from '../extract';
import { genericAdapter } from './generic';
import type { Adapter } from './types';

const names = new Map([
  ['first_name', 'First name'],
  ['last_name', 'Last name'],
  ['preferred_first_name', 'Preferred name'],
  ['email', 'Email'],
  ['phone', 'Phone number'],
  ['resume', 'Resume'],
  ['resume_file', 'Resume'],
  ['linkedin_profile', 'LinkedIn URL'],
  ['website', 'Personal website'],
]);

export const greenhouseAdapter: Adapter = {
  ...genericAdapter,
  name: 'greenhouse',
  detect: (doc) => /^(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io$/i.test(doc.location.hostname) ||
    Boolean(doc.querySelector('form[action*="greenhouse.io"][id*="application"]')),
  extract: (doc, frameId) => extractFields(doc, frameId, 'greenhouse', {
    label(control) {
      const name = (control.getAttribute('name') || control.id).replace(/^job_application\[([^\]]+)\]$/, '$1');
      return names.get(name);
    },
    fileAnchor(input) {
      if (!['resume', 'resume_file'].some((key) => input.name === key || input.id === key ||
          input.name === `job_application[${key}]`)) return;
      return input.closest<HTMLElement>('.field, .file-upload, [data-testid*="resume" i]') ?? undefined;
    },
  }),
};
