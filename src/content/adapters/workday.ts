import { customOptions, elementsInOpenRoots, enabled, resolveIds, visible } from '../dom-utils';
import { extractFields } from '../extract';
import { fillField } from '../fill';
import { genericAdapter } from './generic';
import type { Adapter } from './types';

const automationLabels = new Map([
  ['legalNameSection_firstName', 'First name'],
  ['legalNameSection_lastName', 'Last name'],
  ['legalNameSection_middleName', 'Middle name'],
  ['legalNameSection_localFirstName', 'Local given name'],
  ['legalNameSection_localLastName', 'Local family name'],
  ['preferredNameSection_firstName', 'Preferred name'],
  ['addressSection_addressLine1', 'Address line 1'],
  ['addressSection_addressLine2', 'Address line 2'],
  ['addressSection_city', 'City'],
  ['addressSection_countryRegion', 'State or province'],
  ['addressSection_postalCode', 'Postal code'],
  ['countryDropdown', 'Country'],
  ['email', 'Email'],
  ['phone-number', 'Phone number'],
  ['mobile-number', 'Mobile number'],
  ['phoneCountryCode', 'Phone country code'],
  ['countryPhoneCode', 'Phone country code'],
  ['phoneDeviceType', 'Phone device type'],
  ['phone-device-type', 'Phone device type'],
  ['phoneExtension', 'Phone extension'],
  ['file-upload-input-ref', 'Resume'],
  ['school', 'School or university'],
  ['degree', 'Degree'],
  ['fieldOfStudy', 'Field of study'],
]);

function workdayOptions(control: HTMLElement): HTMLElement[] {
  const standard = customOptions(control);
  if (standard.length) return standard;
  const selector = '[data-automation-id="promptOption"], [data-automation-id="selectOption"]';
  const linked = [...resolveIds(control, 'aria-controls'), ...resolveIds(control, 'aria-owns')];
  const available = linked.length ? linked.flatMap((list) =>
    list.matches(selector) ? [list] : Array.from(list.querySelectorAll(selector)))
    : control.getAttribute('aria-expanded') === 'true' ? elementsInOpenRoots(control.ownerDocument, selector) : [];
  return [...new Set(available)].filter((option): option is HTMLElement =>
    option instanceof HTMLElement && visible(option) && enabled(option) &&
    !(option instanceof HTMLButtonElement && option.form && option.type === 'submit'));
}

export const workdayAdapter: Adapter = {
  ...genericAdapter,
  name: 'workday',
  detect: (doc) => /(?:^|\.)myworkdayjobs\.com$/i.test(doc.location.hostname) ||
    Boolean(doc.querySelector('[data-automation-id="legalNameSection_firstName"]')),
  extract: (doc, frameId) => extractFields(doc, frameId, 'workday', {
    customSelect: [
      'button[aria-haspopup="true"][aria-expanded]', 'button[data-automation-id="phoneDeviceType"]',
      'button[data-automation-id="phone-device-type"]', 'button[data-automation-id="countryPhoneCode"]',
      'button[data-automation-id="phoneCountryCode"]', 'button[data-automation-id="degree"]',
    ].join(', '),
    label(control) {
      const id = control.getAttribute('data-automation-id') || control.id;
      const label = automationLabels.get(id);
      if (label === 'Resume' && !control.closest('[data-automation-id*="resume" i], [data-automation-id="resumeUpload"]')) {
        return undefined;
      }
      return label;
    },
    fileAnchor: (input) =>
      input.closest<HTMLElement>('[data-automation-id*="resume" i], [data-automation-id="file-upload-drop-zone"]') ?? undefined,
  }),
  fill: (target, value, resume) => fillField(target, value, resume, workdayOptions),
};
