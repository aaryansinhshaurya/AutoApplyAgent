import type { z } from 'zod';
import { OutreachReply, PageOutreachRequest, type OutreachRequest, type OutreachResult } from '../../lib/messages';
import { outreachSite } from '../../lib/outreach';
import { defaultResume, resumeAttachmentId } from '../../lib/profile';
import { RESUME_ATTACHMENT_ID, type ResumeFile } from '../../lib/schema';
import { loadOutreachSettings, loadProfile, saveOutreachEditor } from '../../lib/storage';
import { generateOutreach, prepareDraft } from './draft';

const OUTREACH_SCRIPT = 'content-scripts/outreach.js';

async function pageRequest(tabId: number, initialUrl: string, message: z.infer<typeof PageOutreachRequest>): Promise<OutreachResult> {
  try {
    const [injection] = await chrome.scripting.executeScript({ target: { tabId }, files: [OUTREACH_SCRIPT] });
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active || tab.url !== initialUrl || !injection) {
      return { kind: 'error', message: 'The active tab changed. Open the intended page and try again.' };
    }
    const address = injection.documentId ? { documentId: injection.documentId } : { frameId: 0 };
    return OutreachReply.parse(await chrome.tabs.sendMessage(tabId, PageOutreachRequest.parse(message), address));
  } catch {
    return { kind: 'error', message: 'Chrome could not access the composer. Refresh the page or copy the draft manually.' };
  }
}

export async function handleOutreach(request: z.infer<typeof OutreachRequest>): Promise<OutreachResult> {
  try {
    if (request.type === 'OUTREACH_GENERATE') {
      const [settings, profile] = await Promise.all([loadOutreachSettings(), loadProfile()]);
      const editor = await generateOutreach(request.editor, settings, profile);
      await saveOutreachEditor(request.tabId, editor);
      return { kind: 'draft', editor };
    }

    const tab = await chrome.tabs.get(request.tabId);
    const site = tab.url ? outreachSite(tab.url) : undefined;
    if (!tab.active || !tab.url || !site) {
      return { kind: 'error', message: 'Open Gmail or LinkedIn in the active tab.' };
    }
    if (request.type === 'OUTREACH_READ') return pageRequest(request.tabId, tab.url, { type: 'READ_OUTREACH_PAGE' });

    if (site !== request.editor.channel) {
      return { kind: 'error', message: 'Open the matching Gmail or LinkedIn page for this draft.' };
    }
    if (!request.editor.body.trim()) return { kind: 'error', message: 'Write or generate the message before inserting it.' };

    const [settings, profile] = await Promise.all([loadOutreachSettings(), loadProfile()]);
    const draft = prepareDraft(request.editor, settings);
    const availableFiles = new Map(settings.files.map(({ id, file }) => [id, file]));
    for (const resume of profile.resumes) {
      if (resume.file) availableFiles.set(resumeAttachmentId(resume.id), resume.file);
    }
    const defaultFile = defaultResume(profile)?.file;
    if (defaultFile) availableFiles.set(RESUME_ATTACHMENT_ID, defaultFile);
    const files: ResumeFile[] = [];
    for (const ref of new Set(draft.attachments)) {
      const file = availableFiles.get(ref);
      if (!file) return { kind: 'error', message: 'A selected attachment is unavailable. Update the attachments and try again.' };
      files.push(file);
    }

    return pageRequest(request.tabId, tab.url, {
      type: 'INSERT_OUTREACH_DRAFT',
      draft,
      files,
      recipient: request.editor.recipient,
      linkedInMode: request.editor.linkedInMode,
    });
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : 'Outreach was unavailable. Try again.' };
  }
}
