import { compactText, matchingDialingCode, matchingIndex, normalizeLabel } from '../lib/normalize';
import type { FillResult, Resolution, ResumeFile } from '../lib/schema';
import { availableOptions, customOptions, dispatchValueEvents, enabled, setNativeValue, visible } from './dom-utils';
import { isOccupied, type FieldTarget } from './extract';

// Give a custom dropdown time to render its menu after opening or filtering.
const DROPDOWN_WAIT_MS = 500;
const DROPDOWN_POLL_MS = 50;
type OptionReader = (control: HTMLElement) => HTMLElement[];

function interactable(control: HTMLElement): boolean {
  return control.isConnected && enabled(control) &&
    (visible(control) || (control instanceof HTMLInputElement && Array.from(control.labels ?? []).some(visible)));
}

function findOption(labels: string[], values: string[], value: string): number {
  const labelIndex = matchingIndex(labels, value);
  if (labelIndex >= 0) return labelIndex;
  const valueIndex = matchingIndex(values, value);
  if (valueIndex >= 0) return valueIndex;
  return value.startsWith('+') ? matchingDialingCode(labels, values, value) : -1;
}

function fillSelect(select: HTMLSelectElement, values: string[]): boolean {
  const options = availableOptions(select);
  const labels = options.map((option) => option.label);
  const optionValues = options.map((option) => option.value);
  const selected = values.map((value) => options[findOption(labels, optionValues, value)]).filter((option) => option !== undefined);
  const [first] = selected;
  if (!first || selected.length !== values.length || (!select.multiple && selected.length !== 1)) return false;

  if (select.multiple) {
    for (const option of selected) option.selected = true;
  } else {
    setNativeValue(select, first.value);
    // A site can reuse the same value on more than one option.
    if (!first.selected) first.selected = true;
  }
  dispatchValueEvents(select);
  return selected.every((option) => option.selected);
}

function fillChoices(target: FieldTarget, values: string[]): boolean {
  const { choices, field } = target;
  const [firstChoice] = choices;
  const [firstValue] = values;
  if (field.type === 'checkbox' && choices.length === 1 && firstChoice) {
    if (values.length !== 1 || !firstValue) return false;
    const answer = normalizeLabel(firstValue);
    if (['false', 'no', 'off', '0', 'unchecked'].includes(answer)) return !firstChoice.checked;
    if (!['true', 'yes', 'on', '1', 'checked'].includes(answer)) return false;
    if (!interactable(firstChoice)) return false;
    if (!firstChoice.checked) firstChoice.click();
    return firstChoice.checked;
  }

  if (field.type === 'radio' && values.length !== 1) return false;
  const choiceValues = choices.map((choice) => choice.value);
  const selected = new Set(values.map((value) => findOption(field.options ?? [], choiceValues, value)));
  if (selected.has(-1)) return false;
  const controls = [...selected].map((index) => choices[index]).filter((control) => control !== undefined);
  if (controls.length !== selected.size || controls.some((control) => !interactable(control))) return false;
  for (const control of controls) {
    if (control.isConnected && !control.checked) control.click();
  }
  return controls.every((control) => control.checked);
}

async function dropdownOption(control: HTMLElement, value: string, readOptions: OptionReader): Promise<HTMLElement | undefined> {
  const deadline = performance.now() + DROPDOWN_WAIT_MS;
  do {
    const options = readOptions(control);
    const index = findOption(
      options.map((option) => compactText(option.textContent ?? '')),
      options.map((option) => option.getAttribute('data-value') ?? ''),
      value,
    );
    if (index >= 0) return options[index];
    if (!control.isConnected) return;
    await new Promise<void>((resolve) => setTimeout(resolve, DROPDOWN_POLL_MS));
  } while (performance.now() < deadline);
}

async function fillCustomSelect(control: HTMLElement, value: string, readOptions: OptionReader): Promise<boolean> {
  if (!visible(control) || !enabled(control)) return false;
  if (control.getAttribute('aria-expanded') !== 'true') {
    control.focus({ preventScroll: true });
    control.click();
    if (control.getAttribute('aria-expanded') !== 'true' && !readOptions(control).length) {
      control.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    }
  }

  let option = await dropdownOption(control, value, readOptions);
  const input = control instanceof HTMLInputElement ? control : control.querySelector('input');
  if (!option && input && enabled(input) && visible(input) && !input.value) {
    setNativeValue(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    option = await dropdownOption(control, value, readOptions);
    if (!option && input.isConnected && input.value === value) {
      setNativeValue(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
  }
  if (!option?.isConnected) {
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    return false;
  }
  option.click();
  await Promise.resolve();
  return option.getAttribute('aria-selected') === 'true' ||
    (control instanceof HTMLInputElement && control.value === value) ||
    control.getAttribute('aria-expanded') !== 'true' || !visible(option);
}

function attachResume(input: HTMLInputElement, resume: ResumeFile): boolean {
  const accepts = input.accept.toLowerCase().split(',').map((entry) => entry.trim()).filter(Boolean);
  const filename = resume.name.toLowerCase();
  const fileType = resume.type.toLowerCase();
  if (accepts.length && !accepts.some((entry) =>
    entry.startsWith('.') ? filename.endsWith(entry)
      : entry.endsWith('/*') ? fileType.startsWith(entry.slice(0, -1)) : entry === fileType,
  )) return false;

  const decoded = atob(resume.base64);
  const bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
  const transfer = new DataTransfer();
  transfer.items.add(new File([bytes], resume.name, { type: resume.type }));
  input.files = transfer.files;
  dispatchValueEvents(input);
  return Boolean(input.files?.[0]?.name === resume.name);
}

export async function fillField(
  target: FieldTarget,
  value: Resolution['value'],
  resume?: ResumeFile,
  readOptions: OptionReader = customOptions,
): Promise<FillResult> {
  const { field, control } = target;
  const fieldId = field.id;
  const anchoredFile = field.type === 'file' && control.isConnected && enabled(control) &&
    target.fileAnchor?.isConnected && visible(target.fileAnchor);
  if (!interactable(control) && !anchoredFile) {
    return { fieldId, status: 'failed', reason: 'Field became unavailable' };
  }
  if (isOccupied(target)) return { fieldId, status: 'skipped', reason: 'Existing answer' };
  if (value === null) return { fieldId, status: 'skipped', reason: 'Needs review' };

  const values = Array.isArray(value) ? value : [value];
  const [firstValue] = values;
  let filled = false;
  if (firstValue === undefined) return { fieldId, status: 'skipped', reason: 'Needs review' };

  if (field.type === 'file' && control instanceof HTMLInputElement) {
    filled = resume !== undefined && attachResume(control, resume);
  } else if (field.type === 'select' && control instanceof HTMLSelectElement) {
    filled = fillSelect(control, values);
  } else if (field.type === 'radio' || field.type === 'checkbox') {
    filled = fillChoices(target, values);
  } else if (field.type === 'custom-select') {
    filled = values.length === 1 && await fillCustomSelect(control, firstValue, readOptions);
  } else if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    const text = firstValue;
    const fits = control.maxLength < 0 || text.length <= control.maxLength;
    if (values.length === 1 && fits) {
      setNativeValue(control, text);
      if (control.value === text) {
        dispatchValueEvents(control);
        await Promise.resolve();
        filled = control.value === text;
      }
    }
  }

  return filled ? { fieldId, status: 'ok' }
    : { fieldId, status: 'failed', reason: 'The site did not accept the saved answer' };
}
