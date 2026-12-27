import { compactText, normalizeLabel } from '../../lib/normalize';
import { linkedInProfilePath, outreachSite } from '../../lib/outreach';
import { RecipientSchema, type Draft, type Recipient } from '../../lib/schema';
import { dispatchValueEvents, enabled, setNativeValue, visible } from '../dom-utils';
import { editorText, writeEditable } from './editor';

function profileName(doc: Document): HTMLHeadingElement | undefined {
  return Array.from(doc.querySelectorAll<HTMLHeadingElement>('main h1')).find(visible);
}

export function scrapeRecipient(doc: Document): Recipient | undefined {
  if (doc.querySelector('input[name="session_key"], input[autocomplete="current-password"]')) return;
  const path = linkedInProfilePath(doc.location.href);
  const heading = path ? profileName(doc) : undefined;
  const name = compactText(heading?.innerText ?? '').slice(0, 180);
  if (!path || !heading || !name) return;

  const intro = heading.closest('section, .pv-top-card');
  const headline = intro?.querySelector<HTMLElement>('.text-body-medium, [data-generated-suggestion-target] .break-words');
  const title = compactText(headline?.innerText ?? '').slice(0, 220);
  const explicitCompany = intro?.querySelector<HTMLElement>('[aria-label^="Current company" i]')
    ?.getAttribute('aria-label')?.replace(/^current company:?\s*/i, '');
  const company = compactText(explicitCompany || title.match(/\s(?:at|@)\s([^|•]+)/i)?.[1] || '').slice(0, 180);
  const aboutSection = doc.getElementById('about')?.closest('section');
  const aboutBody = aboutSection?.querySelector<HTMLElement>('.inline-show-more-text, [data-generated-suggestion-target]');
  const about = aboutBody && visible(aboutBody) ? compactText(aboutBody.innerText).slice(0, 1200) : '';
  const parsed = RecipientSchema.safeParse({ name, title, company, about, profileUrl: new URL(path, doc.location.origin).href });
  return parsed.success ? parsed.data : undefined;
}

function sameRecipient(container: Element, recipient: Recipient): boolean {
  const expectedPath = recipient.profileUrl ? linkedInProfilePath(recipient.profileUrl) : undefined;
  const header = container.querySelector('.msg-overlay-bubble-header, .msg-thread__topcard, [class*="msg-thread__header"], header') ?? container;
  const links = Array.from(header.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]'));
  const paths = links.map((link) => linkedInProfilePath(link.href)).filter(Boolean);
  if (expectedPath && paths.length) return paths.includes(expectedPath);

  const name = normalizeLabel(recipient.name);
  const headings = header.querySelectorAll<HTMLElement>('h1, h2, h3, [role="heading"], .msg-overlay-bubble-header__title, a[href*="/in/"]');
  return Boolean(name) && Array.from(headings).some((heading) =>
    visible(heading) && normalizeLabel(heading.innerText) === name);
}

export function fillMessage(doc: Document, draft: Draft, recipient: Recipient, mode: 'message' | 'note'): string {
  if (outreachSite(doc.location.href) !== 'linkedin' || draft.channel !== 'linkedin') {
    throw new Error('Open LinkedIn to insert this draft.');
  }

  if (mode === 'note') {
    const expectedPath = recipient.profileUrl ? linkedInProfilePath(recipient.profileUrl) : undefined;
    const currentPath = linkedInProfilePath(doc.location.href);
    const sameProfile = currentPath && (
      expectedPath ? currentPath === expectedPath : normalizeLabel(profileName(doc)?.innerText ?? '') === normalizeLabel(recipient.name)
    );
    const notes = Array.from(doc.querySelectorAll<HTMLTextAreaElement>(
      '[role="dialog"] textarea#custom-message, [role="dialog"] textarea[name="message"], [role="dialog"] textarea[placeholder*="note" i]',
    )).filter((note) => visible(note) && enabled(note));
    const [note] = notes;
    if (!sameProfile || notes.length !== 1 || !note) {
      throw new Error('Open Add a note for this recipient on LinkedIn, then try Insert draft.');
    }
    if (note.value.trim()) throw new Error('The LinkedIn note already contains text. Copy your draft to edit it manually.');
    if (note.maxLength >= 0 && draft.body.length > note.maxLength) throw new Error('This LinkedIn note exceeds the page’s length limit.');
    setNativeValue(note, draft.body);
    dispatchValueEvents(note);
    return 'LinkedIn note inserted. Review it in LinkedIn before sending.';
  }

  const validEditors = Array.from(doc.querySelectorAll<HTMLElement>(
    '.msg-form__contenteditable[contenteditable="true"], [role="dialog"] [contenteditable="true"][role="textbox"]',
  )).filter((editor) => {
    if (!visible(editor) || !enabled(editor)) return false;
    const container = editor.closest('.msg-overlay-conversation-bubble, [role="dialog"], .msg-thread');
    return container && sameRecipient(container, recipient);
  });
  const [editor] = validEditors;
  if (validEditors.length !== 1 || !editor) throw new Error('Open the LinkedIn message composer for this recipient, then try Insert draft.');
  if (editorText(editor)) throw new Error('This LinkedIn message already contains text. Copy your draft to edit it manually.');
  if (!writeEditable(editor, draft.body)) throw new Error('LinkedIn did not accept the draft. Copy it into the composer.');
  return 'LinkedIn message inserted. Review it in LinkedIn before sending.';
}
