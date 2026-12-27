import { outreachSite } from '../../lib/outreach';
import type { Draft, ResumeFile } from '../../lib/schema';
import { enabled, setNativeValue, dispatchValueEvents, visible } from '../dom-utils';
import { editorText, waitFor, writeEditable } from './editor';

const BODY = '[contenteditable="true"][g_editable="true"], [contenteditable="true"][role="textbox"][aria-label="Message Body" i]';
const SUBJECT = 'input[name="subjectbox"]';
const CHIP = '[email], [data-email], [data-hovercard-id]';
type RecipientField = 'to' | 'cc' | 'bcc';
type Composer = { root: HTMLElement; subject: HTMLInputElement; body: HTMLElement };

export function readGmailAccount(doc: Document): string | undefined {
  const label = doc.querySelector('a[aria-label*="Google Account" i]')?.getAttribute('aria-label') ?? '';
  return label.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
}

function composers(doc: Document): Composer[] {
  return Array.from(doc.querySelectorAll<HTMLInputElement>(SUBJECT)).filter(visible).flatMap((subject) => {
    const dialog = subject.closest<HTMLElement>('[role="dialog"], .AD');
    const dialogBody = dialog?.querySelector<HTMLElement>(BODY);
    if (dialog && dialogBody && visible(dialogBody) && dialog.querySelectorAll(SUBJECT).length === 1) {
      return [{ subject, body: dialogBody, root: dialog }];
    }
    for (let root = subject.parentElement; root && root !== doc.body; root = root.parentElement) {
      const body = root.querySelector<HTMLElement>(BODY);
      if (root.querySelectorAll(SUBJECT).length > 1) break;
      if (body && visible(body) && root.querySelector('input[name="to"], [role="combobox"], [name="to"]')) {
        return [{ subject, body, root }];
      }
    }
    return [];
  });
}

export async function openCompose(doc: Document): Promise<Composer> {
  const existing = new Set(doc.querySelectorAll(SUBJECT));
  const launch = Array.from(doc.querySelectorAll<HTMLElement>('[gh="cm"], [role="button"][aria-label="Compose" i]'))
    .find((element) => visible(element) && enabled(element));
  if (!launch) throw new Error('Gmail Compose is unavailable. Open your signed-in Gmail inbox.');
  launch.click();
  const created = await waitFor(() => composers(doc).find(({ subject }) => !existing.has(subject)));
  if (!created) throw new Error('Gmail did not open a fresh compose window. Your draft is still in AutoApplyAgent.');
  return created;
}

function recipientInput(root: HTMLElement, field: RecipientField): HTMLInputElement | HTMLTextAreaElement | undefined {
  const selectors = [
    `input[name="${field}"]`, `textarea[name="${field}"]`,
    `input[aria-label="${field}" i]`, `input[aria-label="${field} recipients" i]`,
    `textarea[aria-label="${field} recipients" i]`,
    ...(field === 'to' ? ['input[aria-label="Recipients" i]'] : []),
  ].join(',');
  return Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(selectors))
    .find((input) => visible(input) && enabled(input));
}

function addedRecipient(root: HTMLElement, address: string): boolean {
  const expected = address.toLowerCase();
  return Array.from(root.querySelectorAll(CHIP)).some((chip) =>
    ['email', 'data-email', 'data-hovercard-id'].some((name) => chip.getAttribute(name)?.toLowerCase() === expected));
}

async function putRecipients(composer: Composer, field: RecipientField, recipients: string[]): Promise<boolean> {
  if (!recipients.length) return true;
  const { root, body } = composer;
  if (!recipientInput(root, field) && field !== 'to') {
    const toggle = Array.from(root.querySelectorAll<HTMLElement>('[role="button"], button, span[role="link"]'))
      .find((element) => visible(element) && enabled(element) &&
        [element.getAttribute('aria-label'), element.getAttribute('data-tooltip'), element.innerText]
          .some((label) => label?.trim().toLowerCase() === field) &&
        !(element instanceof HTMLButtonElement && element.form && element.type === 'submit'));
    toggle?.click();
  }

  for (const address of recipients) {
    const input = await waitFor(() => recipientInput(root, field), 700);
    if (!input || input.value.trim()) return false;
    input.focus();
    setNativeValue(input, address);
    dispatchValueEvents(input);
    // Tab commits the address chip. No send shortcut is emitted.
    const tab = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true });
    Object.defineProperty(tab, 'keyCode', { value: 9 });
    Object.defineProperty(tab, 'which', { value: 9 });
    input.dispatchEvent(tab);
    if (root.ownerDocument.activeElement === input) body.focus();
    if (!(await waitFor(() => addedRecipient(root, address) || undefined, 800))) return false;
  }
  return true;
}

async function putAttachments(composer: Composer, files: ResumeFile[]): Promise<boolean> {
  if (!files.length) return true;
  const transfer = new DataTransfer();
  for (const file of files) {
    const bytes = Uint8Array.from(atob(file.base64), (character) => character.charCodeAt(0));
    transfer.items.add(new File([bytes], file.name, { type: file.type }));
  }
  const { root, body } = composer;
  const picker = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]'))
    .find((input) => !input.disabled && !input.files?.length && (!input.accept || input.accept === '*/*') &&
      (input.multiple || files.length === 1));
  if (picker) {
    picker.files = transfer.files;
    dispatchValueEvents(picker);
  } else {
    // Gmail can accept a drop directly onto the new compose editor.
    for (const type of ['dragenter', 'dragover', 'drop']) {
      body.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }
  }
  return Boolean(await waitFor(() => files.every((file) => Array.from(root.querySelectorAll<HTMLElement>(
    '[title], [aria-label], [download], .aQy',
  )).some((item) => !body.contains(item) && [
    item.title, item.getAttribute('aria-label'), item.getAttribute('download'), item.textContent,
  ].some((text) => text?.trim() === file.name))) || undefined, 1500));
}

export async function fillCompose(doc: Document, draft: Draft, files: ResumeFile[]) {
  if (outreachSite(doc.location.href) !== 'email' || draft.channel !== 'email') {
    throw new Error('Open Gmail to insert this email draft.');
  }
  const composer = await openCompose(doc);
  const { root, subject, body } = composer;
  const signature = body.querySelector('.gmail_signature, [data-smartmail="gmail_signature"]');
  if (subject.value.trim() || (editorText(body) && !signature)) {
    throw new Error('The compose window already contains text. Your draft is still in AutoApplyAgent.');
  }
  const incomplete: string[] = [];
  setNativeValue(subject, draft.subject ?? '');
  dispatchValueEvents(subject);
  if (subject.value !== (draft.subject ?? '')) incomplete.push('subject');
  const signatureText = signature instanceof HTMLElement ? signature.innerText.trim() : '';
  const message = signatureText && draft.body.endsWith('\n' + signatureText)
    ? draft.body.slice(0, -signatureText.length).trimEnd() : draft.body;
  if (!writeEditable(body, signatureText ? message + '\n\n' : message, Boolean(signatureText))) incomplete.push('body');

  for (const [field, addresses] of [['to', draft.to], ['cc', draft.cc], ['bcc', draft.bcc]] as const) {
    if (!(await putRecipients(composer, field, addresses))) incomplete.push(field.toUpperCase());
  }
  if (!(await putAttachments(composer, files))) incomplete.push('attachments');
  const from = root.querySelector<HTMLInputElement>('input[name="from"]')?.value || readGmailAccount(doc);
  return {
    from,
    message: incomplete.length
      ? `Gmail draft opened. Check the following fields: ${incomplete.join(', ')}.`
      : 'Gmail draft filled. Review it in Gmail before sending.',
  };
}
