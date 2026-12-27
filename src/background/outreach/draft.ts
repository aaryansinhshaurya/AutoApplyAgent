import { z } from 'zod';
import { resumeEvidence } from '../../lib/profile';
import { outreachBodyLimit } from '../../lib/outreach';
import {
  DraftSchema, OutreachEditorSchema, type Draft, type OutreachEditor, type OutreachSettings, type Profile,
} from '../../lib/schema';
import { completeWithProviders, configuredProviders } from '../providers/complete';
import { loadProviderSettings } from '../providers/types';
import { chunkSource } from '../rag/chunk';
import { createRetriever } from '../rag/retrieve';
import { outreachInstructions } from './templates';

const EmailList = z.array(z.email().max(254)).max(20);

export function emailAddresses(value: string): string[] {
  return [...new Set(value.split(/[,;\s]+/u).map((part) => part.trim()).filter(Boolean))];
}

export function prepareDraft(editor: OutreachEditor, settings: OutreachSettings): Draft {
  if (editor.body.trim().length > outreachBodyLimit(editor, settings)) {
    throw new Error('Shorten your draft to fit the selected channel.');
  }
  if (editor.channel === 'linkedin') {
    if (!editor.recipient.name.trim()) throw new Error('Enter the LinkedIn recipient’s name.');
    return DraftSchema.parse({ channel: editor.channel, to: [editor.recipient.name], body: editor.body });
  }
  const to = EmailList.safeParse(emailAddresses(editor.to));
  const cc = EmailList.safeParse(emailAddresses(editor.cc));
  const bcc = EmailList.safeParse(emailAddresses(editor.bcc));
  if (!to.success || !cc.success || !bcc.success || !to.data.length) {
    throw new Error('Enter valid email addresses and at least one To recipient.');
  }
  const recipients = [...to.data, ...cc.data, ...bcc.data].map((email) => email.toLowerCase());
  if (new Set(recipients).size !== recipients.length) throw new Error('List each recipient once.');
  return DraftSchema.parse({
    channel: editor.channel,
    from: editor.from || undefined,
    to: to.data,
    cc: cc.data,
    bcc: bcc.data,
    subject: editor.subject.replace(/[\r\n]+/g, ' '),
    body: editor.body,
    attachments: editor.attachments,
  });
}

export async function generateOutreach(
  editor: OutreachEditor,
  settings: OutreachSettings,
  profile: Profile,
): Promise<OutreachEditor> {
  const providers = configuredProviders(await loadProviderSettings());
  if (!providers.length) throw new Error('Enable an AI provider in Options to generate a draft.');

  const goal = editor.goal.trim() || settings.goal;
  if (!goal) throw new Error('Enter a goal for the message.');

  const signature = editor.channel === 'linkedin' && editor.linkedInMode === 'note' ? '' : settings.signature;
  const limit = outreachBodyLimit(editor, settings);
  const bodyLimit = limit - (signature.length ? signature.length + 2 : 0);
  if (bodyLimit < 45) throw new Error('Shorten your outreach signature or increase the message limit.');
  const schema = z.strictObject({
    subject: z.string().trim().min(1).max(160).nullable(),
    body: z.string().trim().min(1).max(bodyLimit).nullable(),
  });

  const chunks = [...chunkSource('resume', resumeEvidence(profile)), ...chunkSource('projects', profile.projectsText)];
  const { name, title, company, about } = editor.recipient;
  const context = [title, company, about].filter(Boolean).join(' ');
  const retrieve = await createRetriever(chunks, [goal], context);
  const relevant = retrieve(goal);
  const evidence = relevant.length ? relevant : chunks.slice(0, 2);
  const template = editor.channel === 'email' ? settings.emailTemplate : settings.linkedinTemplate;
  const prompt = outreachInstructions(editor, bodyLimit, template) + '\n' + JSON.stringify({
    goal,
    recipient: { name, title, company, about },
    applicant: {
      name: profile.details.preferredName || profile.details.firstName || profile.details.name || profile.details.fullName,
      evidence: evidence.map(({ source, text }) => ({ source, text })),
    },
  });
  const result = await completeWithProviders(providers, prompt, schema);
  if (!result.ok) throw new Error(result.message);
  if (!result.value.body) throw new Error('The model needs more context to write a grounded draft.');
  if (editor.channel === 'email' && !result.value.subject) throw new Error('The AI did not provide a subject. Try generating again.');

  return OutreachEditorSchema.parse({
    ...editor,
    subject: editor.channel === 'email' ? result.value.subject?.replace(/[\r\n]+/g, ' ') : '',
    body: signature ? [result.value.body, signature].join('\n\n') : result.value.body,
  });
}
