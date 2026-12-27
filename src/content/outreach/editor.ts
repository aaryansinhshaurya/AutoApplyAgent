import { compactText } from '../../lib/normalize';
import { dispatchValueEvents } from '../dom-utils';

export async function waitFor<T>(read: () => T | undefined, milliseconds = 2200): Promise<T | undefined> {
  const end = performance.now() + milliseconds;
  do {
    const value = read();
    if (value !== undefined) return value;
    await new Promise<void>((resolve) => setTimeout(resolve, 80));
  } while (performance.now() < end);
}

export function editorText(editor: HTMLElement): string {
  return compactText(editor.innerText || editor.textContent || '');
}

export function writeEditable(editor: HTMLElement, text: string, preserveExisting = false): boolean {
  if (!editor.isConnected || !editor.isContentEditable || (!preserveExisting && editorText(editor))) return false;
  const doc = editor.ownerDocument;
  editor.focus();
  const selection = doc.getSelection();
  if (!selection || doc.activeElement !== editor) return false;
  const range = doc.createRange();
  range.selectNodeContents(editor);
  if (preserveExisting) range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);

  // Preserve native editor history and rich-text application input handling.
  if (!doc.execCommand('insertText', false, text)) {
    const fragment = doc.createDocumentFragment();
    text.split('\n').forEach((line, index) => {
      if (index) fragment.append(doc.createElement('br'));
      fragment.append(doc.createTextNode(line));
    });
    if (preserveExisting) editor.prepend(fragment);
    else editor.replaceChildren(fragment);
    dispatchValueEvents(editor);
  }
  return editorText(editor).includes(compactText(text));
}
