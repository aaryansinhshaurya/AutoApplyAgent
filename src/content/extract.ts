import { compactText } from '../lib/normalize';
import type { Field } from '../lib/schema';
import {
  availableOptions, closestComposed, customOptions, elementsInOpenRoots, enabled, groupLabel, readLabel, visible,
} from './dom-utils';

export type FieldTarget = {
  field: Field;
  control: HTMLElement;
  choices: HTMLInputElement[];
};

// Limit extension messages on unusually large pages.
const MAX_FIELDS_PER_FRAME = 250;
const TEXT_INPUTS = new Set(['text', 'email', 'tel', 'url', 'number', 'date', 'month']);
const CONTROLS = 'input, textarea, select, [role="combobox"], [aria-haspopup="listbox"]';

function typeOf(control: HTMLElement): Field['type'] | undefined {
  if (control instanceof HTMLSelectElement) return 'select';
  if (control instanceof HTMLTextAreaElement) return 'textarea';
  if (control instanceof HTMLInputElement) {
    if (control.type === 'radio' || control.type === 'checkbox' || control.type === 'file') return control.type;
    if (!TEXT_INPUTS.has(control.type)) return undefined;
  }
  if (control.matches('[role="combobox"], [aria-haspopup="listbox"]')) return 'custom-select';
  if (control instanceof HTMLInputElement) return 'text';
}

function usable(control: HTMLElement, type: Field['type']): boolean {
  if (!enabled(control) || closestComposed(control, 'nav, footer, [role="search"]')) return false;
  if (type === 'custom-select' && control instanceof HTMLButtonElement && control.form && control.type === 'submit') {
    return false;
  }

  const form = closestComposed(control, 'form');
  if (form?.querySelector('input[type="password"]')) return false;
  if (visible(control)) return true;

  // File pickers and native choices can be hidden behind styled labels.
  return ['file', 'radio', 'checkbox'].includes(type) && control instanceof HTMLInputElement &&
    Array.from(control.labels ?? []).some(visible);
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
          current !== field.label && !/^(?:(?:please )?(?:select|choose|pick)\b|[-—–]+$)/i.test(current)) {
        return true;
      }
    }
  }
  return (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) &&
    Boolean(control.value.trim());
}

export function extractFields(doc: Document, frameId: number, adapter: string): FieldTarget[] {
  const controls = elementsInOpenRoots(doc, CONTROLS).filter((element): element is HTMLElement => {
    if (!(element instanceof HTMLElement)) return false;
    const type = typeOf(element);
    if (type === 'custom-select' && !(element instanceof HTMLInputElement) &&
        element.querySelector('input[role="combobox"]')) return false;
    return Boolean(type && usable(element, type));
  });

  const groups = choiceGroups(controls);
  const targets: FieldTarget[] = [];
  for (const control of controls) {
    const type = typeOf(control);
    if (!type) continue;
    const choices = control instanceof HTMLInputElement ? groups.get(control) ?? [] : [];
    if (choices.length && choices[0] !== control) continue;

    const section = groupLabel(control);
    const explicitLabel = readLabel(control);
    const label = (choices.length > 1 ? section : explicitLabel) || explicitLabel ||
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
    const target: FieldTarget = { field, control, choices };
    field.occupied = isOccupied(target);
    targets.push(target);
    if (targets.length >= MAX_FIELDS_PER_FRAME) break;
  }
  return targets;
}
