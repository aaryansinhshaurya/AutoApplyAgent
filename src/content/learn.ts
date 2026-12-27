import { LearnMessage } from '../lib/messages';
import type { FieldTarget } from './extract';

function selectedValue({ control, choices, field }: FieldTarget): string {
  if (choices.length) {
    const selected = choices.flatMap((choice, index) => choice.checked ? [index] : []);
    const [index] = selected;
    if (selected.length !== 1 || index === undefined) return '';
    return field.options?.[index] ?? choices[index]?.value ?? '';
  }
  if (control instanceof HTMLSelectElement) {
    return control.selectedOptions.length === 1 ? control.selectedOptions[0]?.label ?? '' : '';
  }
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    return control.type === 'file' ? '' : control.value.trim();
  }
  return '';
}

export function watchCorrection(target: FieldTarget, runId: string, signal: AbortSignal): void {
  if (target.field.type === 'file') return;
  let previous = selectedValue(target);
  const onChange = (event: Event) => {
    if (!event.isTrusted) return;
    const value = selectedValue(target);
    if (value === previous) return;
    previous = value;
    const message = LearnMessage.safeParse({ type: 'LEARN', runId, fieldId: target.field.id, value });
    if (message.success) void chrome.runtime.sendMessage(message.data).catch(() => {});
  };
  for (const control of target.choices.length ? target.choices : [target.control]) {
    control.addEventListener('change', onChange, { signal });
  }
}
