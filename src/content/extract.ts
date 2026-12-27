import { MAX_JOB_DESCRIPTION_LENGTH } from '../lib/messages';
import { compactText, normalizeLabel } from '../lib/normalize';
import type { Field, Resolution } from '../lib/schema';
import {
  availableOptions, closestComposed, composedParent, customOptions, elementsInOpenRoots, enabled, groupLabel, readLabel, visible,
} from './dom-utils';

export type FieldTarget = {
  field: Field;
  control: HTMLElement;
  choices: HTMLInputElement[];
  fileAnchor?: HTMLElement;
  profileKey?: Resolution['profileKey'];
  phoneCountry?: Resolution['phoneCountry'];
};

type ExtractOverrides = {
  label?: (control: HTMLElement) => string | undefined;
  fileAnchor?: (input: HTMLInputElement) => HTMLElement | undefined;
  customSelect?: string;
};

// Limit extension messages on unusually large pages.
const MAX_FIELDS_PER_FRAME = 250;
const TEXT_INPUTS = new Set(['text', 'email', 'tel', 'url', 'number', 'date', 'month']);
const CONTROLS = 'input, textarea, select, [role="combobox"], [aria-haspopup="listbox"]';
const DESCRIPTION_BLOCKS = [
  '[itemprop="description"]',
  '[data-testid*="job-description" i]',
  '[data-job-description]',
  '[id*="job-description" i]',
  '[class*="job-description" i]',
  '[class*="job__description" i]',
  'main article',
].join(', ');
const DESCRIPTION_HEADINGS = /^(?:about (?:the|this) (?:job|role|position)|job description|role overview|what you will do|what you ll do|responsibilities|qualifications|requirements)$/;

function typeOf(control: HTMLElement, customSelect: string): Field['type'] | undefined {
  if (control instanceof HTMLSelectElement) return 'select';
  if (control instanceof HTMLTextAreaElement) return 'textarea';
  if (control instanceof HTMLInputElement) {
    if (control.type === 'radio' || control.type === 'checkbox' || control.type === 'file') return control.type;
    if (!TEXT_INPUTS.has(control.type)) return undefined;
  }
  if (control.matches(customSelect)) return 'custom-select';
  if (control instanceof HTMLInputElement) return 'text';
}

function usable(control: HTMLElement, type: Field['type'], fileAnchor?: HTMLElement): boolean {
  if (!enabled(control, type === 'custom-select') || closestComposed(control, 'nav, footer, [role="search"]')) return false;
  if (type === 'custom-select' && control instanceof HTMLButtonElement && control.form && control.type === 'submit') {
    return false;
  }

  const form = closestComposed(control, 'form');
  if (form && Array.from(form.querySelectorAll('input[type="password"]')).some(visible)) return false;
  if (visible(control)) return true;

  // File pickers and native choices can be hidden behind styled labels.
  return (type === 'file' && Boolean(fileAnchor && visible(fileAnchor))) ||
    (['file', 'radio', 'checkbox'].includes(type) && control instanceof HTMLInputElement &&
      Array.from(control.labels ?? []).some(visible));
}

function choiceGroups(controls: HTMLElement[]): Map<HTMLInputElement, HTMLInputElement[]> {
  const byScope = new Map<Node, Map<string, HTMLInputElement[]>>();
  const groups = new Map<HTMLInputElement, HTMLInputElement[]>();
  for (const control of controls) {
    if (!(control instanceof HTMLInputElement) || !['checkbox', 'radio'].includes(control.type)) continue;
    if (!control.name) {
      groups.set(control, [control]);
      continue;
    }
    const scope = control.form ?? control.getRootNode();
    const named = byScope.get(scope) ?? new Map<string, HTMLInputElement[]>();
    byScope.set(scope, named);
    const key = `${control.type}:${control.name}`;
    const group = named.get(key) ?? [];
    named.set(key, group);
    group.push(control);
    groups.set(control, group);
  }
  return groups;
}

export function isOccupied(target: FieldTarget): boolean {
  const { control, choices, field } = target;
  if (choices.length) return choices.some((choice) => choice.checked);
  if (control instanceof HTMLSelectElement) return availableOptions(control).some((option) => option.selected);
  if (control instanceof HTMLInputElement && field.type === 'file') return Boolean(control.files?.length);
  if (field.type === 'custom-select') {
    const selection = control.querySelector('[aria-selected="true"], [class*="singleValue"], [class*="multiValue"]');
    if (selection && !selection.matches('[role="option"]')) return true;
    const container = control.closest('[class*="control"]');
    if (container?.querySelector('[class*="singleValue"], [class*="multiValue"]')) return true;
    if (!(control instanceof HTMLInputElement)) {
      if (control.hasAttribute('data-placeholder')) return false;
      const current = compactText(control.getAttribute('aria-valuetext') ?? control.textContent ?? '');
      if (current && !control.querySelector('[role="listbox"]') &&
          normalizeLabel(current) !== normalizeLabel(field.label) &&
          !/^(?:(?:please )?(?:select|choose|pick)\b|[-—–]+$)/i.test(current)) {
        return true;
      }
    }
  }
  return (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) &&
    Boolean(control.value.trim());
}

function pairPhoneControls(targets: FieldTarget[]) {
  function isNumber(field: Field) {
    return field.type === 'text' && (
      /^(?:phone|telephone|mobile|cell|contact)(?: (?:phone|number|no))*$/.test(normalizeLabel(field.label)) ||
      (field.inputType === 'tel' && !/\b(?:code|extension|area)\b/.test(normalizeLabel(field.label)))
    );
  }

  function closeTogether(country: FieldTarget, phone: FieldTarget): boolean {
    const a = country.control.getBoundingClientRect();
    const b = phone.control.getBoundingClientRect();
    if (a.top < b.bottom && b.top < a.bottom) return true;
    for (let wrapper = composedParent(country.control); wrapper; wrapper = composedParent(wrapper)) {
      if (wrapper.matches('form, main, body')) break;
      const contained = targets.filter(({ control }) => wrapper.contains(control));
      if (contained.some((target) => target === phone)) return contained.length === 2;
    }
    return false;
  }

  for (const [index, country] of targets.entries()) {
    const { field } = country;
    const label = normalizeLabel(field.label);
    const token = field.autocomplete?.split(/\s+/) ?? [];
    const explicit = token.includes('tel-country-code') || /^(?:(?:phone|mobile) country(?: code)?|country phone(?: code)?|(?:country )?(?:dial|dialing|calling) code|isd code)$/.test(label);
    const hasCallingCodes = field.options?.some((option) => /\+[1-9]\d{0,2}\b/.test(option));
    if (!explicit && !/^(?:country|country code)$/.test(label)) continue;
    if (!explicit && !hasCallingCodes && (token.includes('country') || token.includes('country-name') ||
        /\baddress\b/.test(normalizeLabel(field.section ?? '')))) continue;
    if (!explicit && field.type !== 'select' && field.type !== 'custom-select' && label !== 'country code') continue;

    const neighbors = [targets[index + 1], targets[index - 1]];
    const phone = neighbors.find((candidate) => candidate && !candidate.field.phonePart &&
      isNumber(candidate.field) && closestComposed(candidate.control, 'form') === closestComposed(country.control, 'form') &&
      (explicit || hasCallingCodes || closeTogether(country, candidate) ||
        field.adapter === 'greenhouse' && candidate === targets[index + 1]));
    if (phone) {
      field.phonePart = /^(?:mobile|cell)\b/.test(normalizeLabel(phone.field.label)) || label.startsWith('mobile ')
        ? 'mobile-country-code' : 'country-code';
      phone.field.phonePart = 'national-number';
    }
  }
}

export function extractFields(doc: Document, frameId: number, adapter: string, overrides: ExtractOverrides = {}): FieldTarget[] {
  const fileAnchors = new Map<HTMLElement, HTMLElement>();
  const customSelect = ['[role="combobox"]', '[aria-haspopup="listbox"]', overrides.customSelect].filter(Boolean).join(', ');
  const controls = elementsInOpenRoots(doc, overrides.customSelect ? `${CONTROLS}, ${overrides.customSelect}` : CONTROLS).filter((element): element is HTMLElement => {
    if (!(element instanceof HTMLElement)) return false;
    const type = typeOf(element, customSelect);
    if (type === 'custom-select' && !(element instanceof HTMLInputElement) &&
        element.querySelector('input[role="combobox"]')) return false;
    const fileAnchor = type === 'file' && element instanceof HTMLInputElement ? overrides.fileAnchor?.(element) : undefined;
    if (fileAnchor) fileAnchors.set(element, fileAnchor);
    return Boolean(type && usable(element, type, fileAnchor));
  });

  const groups = choiceGroups(controls);
  const targets: FieldTarget[] = [];
  for (const control of controls) {
    const type = typeOf(control, customSelect);
    if (!type) continue;
    const choices = control instanceof HTMLInputElement ? groups.get(control) ?? [] : [];
    if (choices.length && choices[0] !== control) continue;

    const section = groupLabel(control);
    const explicitLabel = overrides.label?.(control) || readLabel(control);
    const label = (choices.length > 1 ? section || readLabel(control) : explicitLabel) || explicitLabel ||
      compactText(control.getAttribute('name') ?? '');
    const autocomplete = control.getAttribute('autocomplete') ?? undefined;
    if (!label && !autocomplete && type !== 'file') continue;

    const options = control instanceof HTMLSelectElement ? availableOptions(control) : [];
    const custom = type === 'custom-select' ? customOptions(control) : [];
    const maxLength = control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement
      ? control.maxLength : -1;
    const choiceLabels = choices.map((choice) => readLabel(choice) || choice.value);
    const hasChoices = type === 'radio' || choices.length > 1;
    const field: Field = {
      id: `${frameId}:${targets.length}`,
      frameId,
      adapter,
      type,
      label,
      required: control.matches('[required], [aria-required="true"]') ||
        choices.some((choice) => choice.required),
      section: section || undefined,
      autocomplete,
      inputType: control instanceof HTMLInputElement ? control.type : undefined,
      options: hasChoices ? choiceLabels
        : type === 'select' ? options.map((option) => option.label)
        : custom.length ? custom.map((option) => compactText(option.textContent ?? '')) : undefined,
      optionValues: hasChoices ? choices.map((choice) => choice.value)
        : type === 'select' ? options.map((option) => option.value) : undefined,
      maxLength: maxLength >= 0 ? maxLength : undefined,
      occupied: false,
      multiple: choices.length > 1 && type === 'checkbox' ||
        control instanceof HTMLSelectElement && control.multiple,
    };
    const target: FieldTarget = { field, control, choices, fileAnchor: fileAnchors.get(control) };
    field.occupied = isOccupied(target);
    targets.push(target);
    if (targets.length >= MAX_FIELDS_PER_FRAME) break;
  }
  pairPhoneControls(targets);
  return targets;
}

export function extractJobDescription(doc: Document): string {
  const title = Array.from(doc.querySelectorAll('h1')).find(visible)?.innerText ?? '';
  const descriptions = elementsInOpenRoots(doc, DESCRIPTION_BLOCKS)
    .filter((node): node is HTMLElement => node instanceof HTMLElement &&
      visible(node) && !node.querySelector('form, input, textarea, select'))
    .map((node) => compactText(node.innerText))
    .filter((text) => text.length >= 100);

  if (!descriptions.length) {
    const headings = doc.querySelectorAll<HTMLElement>('h2, h3, h4, [role="heading"]');
    for (const heading of headings) {
      if (!visible(heading) || !DESCRIPTION_HEADINGS.test(normalizeLabel(heading.innerText))) continue;
      let description = heading.innerText;
      for (let block = heading.nextElementSibling; block; block = block.nextElementSibling) {
        if (block.matches('h1, h2, h3, h4, [role="heading"], form') ||
            block.querySelector('h1, h2, h3, h4, [role="heading"], form, input, textarea, select')) break;
        if (block instanceof HTMLElement && visible(block)) description += ' ' + block.innerText;
        if (description.length >= MAX_JOB_DESCRIPTION_LENGTH) break;
      }
      const text = compactText(description);
      if (text.length >= 100) descriptions.push(text);
    }
  }
  return compactText([title, ...new Set(descriptions)].join(' ')).slice(0, MAX_JOB_DESCRIPTION_LENGTH);
}
