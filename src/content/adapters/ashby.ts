import { extractFields } from '../extract';
import { genericAdapter } from './generic';
import type { Adapter } from './types';

const systemFields = new Map([
  ['_systemfield_name', 'Full name'],
  ['_systemfield_email', 'Email'],
  ['_systemfield_phone', 'Phone number'],
  ['_systemfield_resume', 'Resume'],
]);

export const ashbyAdapter: Adapter = {
  ...genericAdapter,
  name: 'ashby',
  detect: (doc) => doc.location.hostname === 'jobs.ashbyhq.com' ||
    Boolean(doc.querySelector('input[name="_systemfield_name"], input[name="_systemfield_email"]')),
  extract: (doc, frameId) => extractFields(doc, frameId, 'ashby', {
    label: (control) => systemFields.get(control.getAttribute('name') || control.id),
    fileAnchor: (input) => {
      if (input.name !== '_systemfield_resume' && input.id !== '_systemfield_resume') return;
      return input.closest<HTMLElement>('[class*="fileInput" i], [class*="formField" i]') ?? undefined;
    },
  }),
};
