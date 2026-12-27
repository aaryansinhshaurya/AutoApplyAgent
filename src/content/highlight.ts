import { visible } from './dom-utils';

const highlights = {
  rules: { color: '#2a6e55', label: 'Filled by AutoApplyAgent' },
  cache: { color: '#987442', label: 'Filled from a saved match by AutoApplyAgent' },
  embedding: { color: '#4f7fa8', label: 'Filled from an embedding match by AutoApplyAgent' },
  llm: { color: '#6b5bff', label: 'AI draft from AutoApplyAgent. Review before submitting.' },
  review: { color: '#ad6400', label: 'Needs review in AutoApplyAgent' },
};

export function highlight(control: HTMLElement, state: keyof typeof highlights): void {
  if (!visible(control) && control instanceof HTMLInputElement) {
    control = Array.from(control.labels ?? []).find(visible) ?? control;
  }
  const { color, label } = highlights[state];
  control.style.setProperty('outline', `2px solid ${color}`);
  control.style.setProperty('outline-offset', '2px');
  control.dataset.autoapplyagent = state;
  if (!control.title || Object.values(highlights).some((item) => item.label === control.title)) {
    control.title = label;
  }
}
