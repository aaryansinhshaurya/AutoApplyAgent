import { OUTREACH_EMAIL_MAX, type OutreachEditor, type OutreachSettings } from './schema';

export function outreachSite(value: string): 'linkedin' | 'email' | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return;
    if (url.hostname === 'www.linkedin.com' || url.hostname === 'linkedin.com') return 'linkedin';
    if (url.hostname === 'mail.google.com') return 'email';
  } catch {
    // Chrome can have an empty or privileged URL open.
  }
}

export function linkedInProfilePath(value: string): string | undefined {
  if (outreachSite(value) !== 'linkedin') return;
  return new URL(value).pathname.match(/^\/in\/[^/]+/i)?.[0]?.toLowerCase();
}

export function outreachBodyLimit(
  editor: Pick<OutreachEditor, 'channel' | 'linkedInMode'>,
  settings: Pick<OutreachSettings, 'linkedInNoteLimit' | 'linkedInMessageLimit'>,
): number {
  if (editor.channel === 'email') return OUTREACH_EMAIL_MAX;
  return editor.linkedInMode === 'note' ? settings.linkedInNoteLimit : settings.linkedInMessageLimit;
}
