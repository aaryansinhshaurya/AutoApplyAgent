import { useEffect, useState } from 'react';
import { OutreachReply } from '../../lib/messages';
import { outreachBodyLimit, outreachSite } from '../../lib/outreach';
import { RESUME_ATTACHMENT_ID, type OutreachEditor, type OutreachSettings } from '../../lib/schema';
import { loadOutreachEditor, loadOutreachSettings, loadProfile, saveOutreachEditor } from '../../lib/storage';

type AttachmentChoice = { id: string; name: string };
type Action = 'OUTREACH_READ' | 'OUTREACH_GENERATE' | 'OUTREACH_INSERT';

export default function OutreachPanel({ tabId, tabUrl }: { tabId: number | undefined; tabUrl: string }) {
  const [editor, setEditor] = useState<OutreachEditor>();
  const [settings, setSettings] = useState<OutreachSettings>();
  const [files, setFiles] = useState<AttachmentChoice[]>([]);
  const [busy, setBusy] = useState<Action>();
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const site = outreachSite(tabUrl);

  useEffect(() => {
    if (tabId === undefined) return;
    let current = true;
    void Promise.all([loadOutreachSettings(), loadProfile(), loadOutreachEditor(tabId)]).then(([stored, profile, previous]) => {
      if (!current) return;
      setSettings(stored);
      const availableFiles = [
        ...(profile.resumeFile ? [{ id: RESUME_ATTACHMENT_ID, name: profile.resumeFile.name }] : []),
        ...stored.files.map(({ id, file }) => ({ id, name: file.name })),
      ];
      setFiles(availableFiles);
      const availableIds = new Set(availableFiles.map(({ id }) => id));
      setEditor(previous ? { ...previous, attachments: previous.attachments.filter((id) => availableIds.has(id)) } : {
        channel: site === 'linkedin' ? 'linkedin' : 'email',
        linkedInMode: 'message',
        recipient: { name: '' },
        goal: stored.goal,
        from: '',
        to: '',
        cc: '',
        bcc: '',
        subject: '',
        body: '',
        attachments: stored.attachResume && profile.resumeFile ? [RESUME_ATTACHMENT_ID] : [],
      });
    }).catch(() => {
      if (current) setFeedback({ text: 'Could not load outreach settings.', error: true });
    });
    return () => { current = false; };
  }, [tabId, site]);

  function update(changes: Partial<OutreachEditor>) {
    if (!editor || tabId === undefined) return;
    const next = { ...editor, ...changes };
    setEditor(next);
    void saveOutreachEditor(tabId, next).catch(() => {});
  }

  async function act(action: Action) {
    if (tabId === undefined || !editor || busy) return;
    setBusy(action);
    setFeedback(undefined);
    try {
      const request = action === 'OUTREACH_READ' ? { type: action, tabId } : { type: action, tabId, editor };
      const result = OutreachReply.parse(await chrome.runtime.sendMessage(request));
      if (result.kind === 'error') {
        setFeedback({ text: result.message, error: true });
      } else if (result.kind === 'context') {
        if (result.context.recipient) {
          const sameRecipient = editor.recipient.profileUrl
            ? editor.recipient.profileUrl === result.context.recipient.profileUrl
            : editor.recipient.name.trim().toLowerCase() === result.context.recipient.name.toLowerCase();
          if (!sameRecipient && editor.body.trim()) {
            setFeedback({ text: 'Copy or clear your current draft before reading a different profile.', error: true });
            return;
          }
          const replacingRecipient = Boolean(editor.recipient.name || editor.recipient.profileUrl) && !sameRecipient;
          update({
            recipient: result.context.recipient,
            ...(replacingRecipient ? { to: result.context.recipient.email ?? '', subject: '' } : {}),
          });
          setFeedback({ text: 'LinkedIn profile details added.' });
        } else {
          update({ from: result.context.from ?? '' });
          setFeedback({ text: result.context.from ? 'Current Gmail account detected.' : 'Gmail will use its selected sender.' });
        }
      } else if (result.kind === 'draft') {
        setEditor(result.editor);
        setFeedback({ text: 'Draft ready to review and edit.' });
      } else {
        if (result.from) update({ from: result.from });
        setFeedback({ text: result.message });
      }
    } catch {
      setFeedback({ text: 'The outreach action could not be completed. Try again.', error: true });
    } finally {
      setBusy(undefined);
    }
  }

  async function copyDraft() {
    if (!editor?.body.trim()) return;
    const text = editor.channel === 'email' && editor.subject
      ? [editor.subject, editor.body].join('\n\n') : editor.body;
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ text: 'Draft copied.' });
    } catch {
      setFeedback({ text: 'Select the draft text and copy it manually.', error: true });
    }
  }

  if (!editor || !settings) {
    return <p className="mt-4 text-sm text-slate-700">{feedback?.text ?? (tabId === undefined ? 'Open Gmail or LinkedIn to start.' : 'Loading outreach…')}</p>;
  }

  const email = editor.channel === 'email';
  const limit = outreachBodyLimit(editor, settings);
  const overLimit = editor.body.length > limit;

  return (
    <section className="card mt-4 p-4">
      <fieldset disabled={Boolean(busy)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="field-label">
            Channel
            <select className="field-input" value={editor.channel} onChange={(event) => update({ channel: event.target.value === 'email' ? 'email' : 'linkedin' })}>
              <option value="email">Cold email</option>
              <option value="linkedin">LinkedIn</option>
            </select>
          </label>
          {email ? (
            <label className="field-label">From
              <input className="field-input bg-stone-50" value={editor.from} placeholder="Selected Gmail sender" readOnly />
            </label>
          ) : (
            <label className="field-label">
              LinkedIn format
              <select className="field-input" value={editor.linkedInMode}
                onChange={(event) => update({ linkedInMode: event.target.value === 'note' ? 'note' : 'message' })}>
                <option value="message">Message</option>
                <option value="note">Connection note</option>
              </select>
            </label>
          )}
        </div>

        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <label className="field-label">{email ? 'Recipient name' : 'To'}
            <input className="field-input" value={editor.recipient.name} maxLength={180}
              onChange={(event) => update({ recipient: { ...editor.recipient, name: event.target.value } })} />
          </label>
          {site && <button type="button" className="secondary-button" onClick={() => void act('OUTREACH_READ')}>
            {busy === 'OUTREACH_READ' ? 'Reading…' : site === 'linkedin' ? 'Read profile' : 'Read Gmail'}
          </button>}
        </div>

        {email && (
          <>
            <label className="field-label">To
              <input className="field-input" maxLength={4500} value={editor.to} placeholder="name@example.com"
                onChange={(event) => update({ to: event.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field-label">Cc
                <input className="field-input" maxLength={4500} value={editor.cc} onChange={(event) => update({ cc: event.target.value })} />
              </label>
              <label className="field-label">Bcc
                <input className="field-input" maxLength={4500} value={editor.bcc} onChange={(event) => update({ bcc: event.target.value })} />
              </label>
            </div>
          </>
        )}

        <details className="rounded-lg border border-stone-200 p-3">
          <summary className="cursor-pointer text-sm font-medium">Recipient context</summary>
          <div className="mt-2 space-y-2">
            <label className="field-label">Role
              <input className="field-input" maxLength={220} value={editor.recipient.title ?? ''}
                onChange={(event) => update({ recipient: { ...editor.recipient, title: event.target.value } })} />
            </label>
            <label className="field-label">Company
              <input className="field-input" maxLength={180} value={editor.recipient.company ?? ''}
                onChange={(event) => update({ recipient: { ...editor.recipient, company: event.target.value } })} />
            </label>
            <label className="field-label">About
              <textarea className="field-input" rows={2} maxLength={1200} value={editor.recipient.about ?? ''}
                onChange={(event) => update({ recipient: { ...editor.recipient, about: event.target.value } })} />
            </label>
          </div>
        </details>

        <label className="field-label">Goal
          <input className="field-input" maxLength={450} value={editor.goal} onChange={(event) => update({ goal: event.target.value })} />
        </label>
        <button type="button" className="primary-button w-full" onClick={() => void act('OUTREACH_GENERATE')}>
          {busy === 'OUTREACH_GENERATE' ? 'Drafting…' : 'Generate draft'}
        </button>

        {email && <label className="field-label">Subject
          <input className="field-input" maxLength={160} value={editor.subject} onChange={(event) => update({ subject: event.target.value })} />
        </label>}
        <label className="field-label">
          <span className="flex justify-between gap-2">
            {email ? 'Body' : 'Message'}
            <span className={overLimit ? 'text-red-800' : 'font-normal text-slate-500'}>{editor.body.length} / {limit}</span>
          </span>
          <textarea className="field-input" rows={email ? 6 : 5} maxLength={limit} value={editor.body}
            onChange={(event) => update({ body: event.target.value })} />
        </label>
        {email && (
          <div className="space-y-1.5">
            <span className="field-label">Attachments</span>
            {files.map((file) => (
              <label key={file.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="accent-teal-800" checked={editor.attachments.includes(file.id)}
                  onChange={(event) => update({ attachments: event.target.checked ? [...editor.attachments, file.id]
                    : editor.attachments.filter((id) => id !== file.id) })} />
                <span className="break-all">{file.name}</span>
              </label>
            ))}
            {!files.length && <p className="text-sm text-slate-600">Add attachments in Options under Outreach.</p>}
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" className="primary-button flex-1" disabled={!editor.body.trim() || overLimit || site !== editor.channel}
            onClick={() => void act('OUTREACH_INSERT')}>
            {busy === 'OUTREACH_INSERT' ? 'Inserting…' : 'Insert draft'}
          </button>
          <button type="button" className="secondary-button" disabled={!editor.body.trim()} onClick={() => void copyDraft()}>Copy</button>
          <button type="button" className="secondary-button" disabled={!editor.body && !editor.subject}
            onClick={() => update({ subject: '', body: '' })}>Clear</button>
        </div>
      </fieldset>
      <div className="mt-3 text-sm text-slate-600" aria-live="polite">
        {feedback ? <p className={feedback.error ? 'text-red-800' : 'text-slate-700'}>{feedback.text}</p>
          : <p>{email ? 'Review and send the draft in Gmail.' : 'Open the intended LinkedIn composer before inserting.'}</p>}
      </div>
    </section>
  );
}
