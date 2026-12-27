import { visible } from './dom-utils';

const FILLED_COLOR = '#138061';
const REVIEW_COLOR = '#ad6400';
const AI_DRAFT_COLOR = '#6941a5';
const labels = {
  filled: 'Filled by AutoApplyAgent',
  review: 'Needs review in AutoApplyAgent',
  'ai-draft': 'AI draft from AutoApplyAgent. Review before submitting.',
};

export function highlight(control: HTMLElement, state: keyof typeof labels): void {
  if (!visible(control) && control instanceof HTMLInputElement) {
    control = Array.from(control.labels ?? []).find(visible) ?? control;
  }
  const color = state === 'filled' ? FILLED_COLOR : state === 'ai-draft' ? AI_DRAFT_COLOR : REVIEW_COLOR;
  control.style.setProperty('outline', `2px solid ${color}`);
  control.style.setProperty('outline-offset', '2px');
  control.dataset.autoapplyagent = state;
  if (!control.title || Object.values(labels).includes(control.title)) {
    control.title = labels[state];
  }
}
