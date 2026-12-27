import { compactText } from '../lib/normalize';

export type NativeControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export function elementsInOpenRoots(root: Document | ShadowRoot, selector: string): Element[] {
  const found: Element[] = [];
  for (const element of root.querySelectorAll('*')) {
    if (element.matches(selector)) found.push(element);
    if (element.shadowRoot) found.push(...elementsInOpenRoots(element.shadowRoot, selector));
  }
  return found;
}

export function composedParent(element: Element): Element | null {
  if (element.assignedSlot) return element.assignedSlot;
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

export function closestComposed(element: Element, selector: string): Element | null {
  for (let current: Element | null = element; current; current = composedParent(current)) {
    if (current.matches(selector)) return current;
  }
  return null;
}

export function visible(element: Element): boolean {
  if (!element.getClientRects().length) return false;
  const style = getComputedStyle(element);
  return style.visibility === 'visible' &&
    !closestComposed(element, '[hidden], [inert], [aria-hidden="true"]');
}

export function enabled(element: HTMLElement, allowReadOnly = false): boolean {
  return !element.matches(':disabled, [aria-disabled="true"]') &&
    (allowReadOnly || !element.matches('[readonly], [aria-readonly="true"]')) &&
    !closestComposed(element, '[inert], [aria-disabled="true"]');
}

export function resolveIds(element: Element, attribute: string): Element[] {
  const root = element.getRootNode();
  if (!(root instanceof Document || root instanceof ShadowRoot)) return [];

  return (element.getAttribute(attribute) ?? '').split(/\s+/).flatMap((id) => {
    const match = id ? root.getElementById(id) : null;
    return match ? [match] : [];
  });
}

export function readLabel(element: HTMLElement): string {
  const labels = 'labels' in element ? (element as NativeControl).labels : null;
  const explicit = Array.from(labels ?? [], (label) => label.innerText || label.textContent).join(' ');
  const referenced = resolveIds(element, 'aria-labelledby').filter((label) => label !== element)
    .map((label) => label.textContent).join(' ');
  const aria = element.getAttribute('aria-label');
  const previous = element.previousElementSibling;
  const nearby = previous?.matches('label, legend, span, p, strong, div') &&
    (!previous.children.length || previous.matches('label, legend') && !previous.querySelector('input, select, textarea, button'))
    ? compactText(previous.textContent ?? '')
    : '';
  const adjacent = element.previousSibling?.nodeType === Node.TEXT_NODE
    ? compactText(element.previousSibling.textContent ?? '')
    : '';

  // Long neighboring prose is more likely an instruction or unrelated page copy.
  const MAX_NEARBY_LABEL_LENGTH = 100;
  return [referenced, aria, explicit, nearby, adjacent, element.getAttribute('placeholder')]
    .map((text) => compactText(text ?? ''))
    .find((text, index) => text && ((index !== 3 && index !== 4) || text.length <= MAX_NEARBY_LABEL_LENGTH)) ?? '';
}

export function groupLabel(element: HTMLElement): string {
  const group = closestComposed(element, '[role="radiogroup"], [role="group"], fieldset');
  if (!(group instanceof HTMLElement)) return '';
  return compactText(resolveIds(group, 'aria-labelledby').map((label) => label.textContent).join(' ') ||
    group.getAttribute('aria-label') ||
    group.querySelector(':scope > legend')?.textContent ||
    '');
}

export function availableOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(select.options).filter((option) =>
    option.value.trim() && !option.hidden && !option.matches(':disabled') &&
    !/^\s*(?:-+\s*)?(?:select|choose)(?:\s+(?:an?|one|your)\b.*|\s*\.{2,}|\s*$)/i.test(option.label),
  );
}

export function setNativeValue(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  value: string,
): void {
  const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype
    : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype
    : HTMLTextAreaElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (!setter) throw new Error('This control does not have a native value setter.');
  setter.call(element, value);
}

export function dispatchValueEvents(element: HTMLElement): void {
  element.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  element.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}

export function customOptions(control: HTMLElement): HTMLElement[] {
  const lists = [...resolveIds(control, 'aria-controls'), ...resolveIds(control, 'aria-owns')];
  if (!lists.length && control.getAttribute('aria-expanded') === 'true') {
    const visibleLists = elementsInOpenRoots(control.ownerDocument, '[role="listbox"]').filter(visible);
    const [list] = visibleLists;
    if (visibleLists.length === 1 && list) lists.push(list);
  }

  const options = new Set<HTMLElement>();
  for (const list of lists) {
    for (const option of list.matches('[role="option"]') ? [list] : list.querySelectorAll('[role="option"]')) {
      if (option instanceof HTMLElement && visible(option) && enabled(option) &&
          !(option instanceof HTMLButtonElement && option.form && option.type === 'submit')) {
        options.add(option);
      }
    }
  }
  return [...options];
}
