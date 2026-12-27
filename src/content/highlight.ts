import { visible } from './dom-utils';

const FILLED_COLOR = '#138061';
const REVIEW_COLOR = '#ad6400';

export function highlight(control: HTMLElement, state: 'filled' | 'review'): void {
  if (!visible(control) && control instanceof HTMLInputElement) {
    control = Array.from(control.labels ?? []).find(visible) ?? control;
  }
  const label = state === 'filled' ? 'Filled by AutoApplyAgent' : 'Needs review in AutoApplyAgent';
  control.style.setProperty('outline', `2px solid ${state === 'filled' ? FILLED_COLOR : REVIEW_COLOR}`);
  control.style.setProperty('outline-offset', '2px');
  control.dataset.autoapplyagent = state;
  if (!control.title || control.title === 'Filled by AutoApplyAgent' || control.title === 'Needs review in AutoApplyAgent') {
    control.title = label;
  }
}
