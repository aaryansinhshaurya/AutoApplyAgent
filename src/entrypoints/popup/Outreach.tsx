import { useEffect, useState } from 'react';
import { OutreachReply } from '../../lib/messages';
import { outreachBodyLimit, outreachSite } from '../../lib/outreach';
import { defaultResume, resumeAttachmentId } from '../../lib/profile';
import { MAX_OUTREACH_FILES, RESUME_ATTACHMENT_ID, type OutreachEditor, type OutreachSettings } from '../../lib/schema';
import { loadOutreachEditor, loadOutreachSettings, loadProfile, saveOutreachEditor } from '../../lib/storage';

type AttachmentChoice = { id: string; name: string };
type Action = 'OUTREACH_READ' | 'OUTREACH_GENERATE' | 'OUTREACH_INSERT';

export default function OutreachPanel({ tabId, tabUrl }: { tabId: number | undefined; tabUrl: string }) {
  const [editor, setEditor] = useState<OutreachEditor>();
  const [settings, setSettings] = useState<OutreachSettings>();
  const [files, setFiles] = useState<AttachmentChoice[]>([]);
  const [busy, setBusy] = useState<Action>();
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [view, setView] = useState<'setup' | 'draft'>('setup');
  const site = outreachSite(tabUrl);

  useEffect(() => {
    if (tabId === undefined) return;
    let current = true;
    void Promise.all([loadOutreachSettings(), loadProfile(), loadOutreachEditor(tabId)]).then(([stored, profile, previous]) => {
      if (!current) return;
      setSettings(stored);
      const resume = defaultResume(profile);
      const defaultAttachment = resume?.file ? resumeAttachmentId(resume.id) : undefined;
      const availableFiles = [
        ...profile.resumes.flatMap(({ id, name, file }) => file ? [{ id: resumeAttachmentId(id), name: `${name} · ${file.name}` }] : []),
        ...stored.files.map(({ id, file }) => ({ id, name: file.name })),
      ];
      setFiles(availableFiles);
      const availableIds = new Set(availableFiles.map(({ id }) => id));
      setView(previous?.body.trim() ? 'draft' : 'setup');
      setEditor(previous ? { ...previous, attachments: previous.attachments
        .map((id) => id === RESUME_ATTACHMENT_ID ? defaultAttachment ?? id : id)
        .filter((id) => availableIds.has(id)) } : {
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
        attachments: stored.attachResume && defaultAttachment ? [defaultAttachment] : [],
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

  function show(next: 'setup' | 'draft') {
    setView(next);
    window.scrollTo({ top: 0 });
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
        show('draft');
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
    return <p className="popup-status" role="status" data-tone={feedback?.error ? 'error' : undefined}>
      {feedback?.text ?? (tabId === undefined ? 'Open Gmail or LinkedIn to start.' : 'Loading outreach…')}
    </p>;
  }

  const email = editor.channel === 'email';
  const limit = outreachBodyLimit(editor, settings);
  const overLimit = editor.body.length > limit;

  return (
    <div>
      <fieldset disabled={Boolean(busy)} className="space-y-3">
      {view === 'setup' ? <section className="space-y-3" aria-labelledby="outreach-setup">
        <div className="flex items-center justify-between gap-2">
          <h2 id="outreach-setup" className="popup-title">Compose outreach</h2>
          <button type="button" className="secondary-button compact-button" onClick={() => show('draft')}>Edit draft</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="field-label">
            Channel
            <select className="field-input" value={editor.channel} data-filled="true"
              onChange={(event) => update({ channel: event.target.value === 'email' ? 'email' : 'linkedin' })}>
              <option value="email">Cold email</option>
              <option value="linkedin">LinkedIn</option>
            </select>
          </label>
          {email ? (
            <label className="field-label">From
              <input className="field-input" value={editor.from} data-filled={Boolean(editor.from.trim())}
                placeholder="Selected Gmail sender" title={editor.from} readOnly />
            </label>
          ) : (
            <label className="field-label">
              LinkedIn format
              <select className="field-input" value={editor.linkedInMode} data-filled="true"
                onChange={(event) => update({ linkedInMode: event.target.value === 'note' ? 'note' : 'message' })}>
                <option value="message">Message</option>
                <option value="note">Connection note</option>
              </select>
            </label>
          )}
        </div>

        <div className={`grid items-end gap-3 ${email ? 'grid-cols-2' : 'grid-cols-[minmax(0,1fr)_auto]'}`}>
          <label className="field-label">{email ? 'Recipient name' : 'To'}
            <input className="field-input" value={editor.recipient.name} maxLength={180}
              data-filled={Boolean(editor.recipient.name.trim())}
              onChange={(event) => update({ recipient: { ...editor.recipient, name: event.target.value } })} />
          </label>
          {email && <label className="field-label">To
            <input className="field-input" maxLength={4500} value={editor.to} placeholder="name@example.com"
              data-filled={Boolean(editor.to.trim())}
              onChange={(event) => update({ to: event.target.value })} />
          </label>}
          {!email && site && <button type="button" className="secondary-button" onClick={() => void act('OUTREACH_READ')}>
            {busy === 'OUTREACH_READ' ? 'Reading…' : site === 'linkedin' ? 'Read profile' : 'Read Gmail'}
          </button>}
        </div>

        <label className="field-label">Goal
          <input className="field-input" maxLength={450} value={editor.goal} data-filled={Boolean(editor.goal.trim())}
            onChange={(event) => update({ goal: event.target.value })} />
        </label>
        <button type="button" className="primary-button w-full" onClick={() => void act('OUTREACH_GENERATE')}>
          {busy === 'OUTREACH_GENERATE' ? 'Drafting…' : 'Generate draft'}
        </button>

        {email && <details className="popup-details" open={Boolean(editor.cc || editor.bcc)}>
          <summary className="disclosure-heading text-sm font-semibold">Cc and Bcc</summary>
          <div className="disclosure-content grid grid-cols-2 gap-3">
            <label className="field-label">Cc
              <input className="field-input" maxLength={4500} value={editor.cc} data-filled={Boolean(editor.cc.trim())}
                onChange={(event) => update({ cc: event.target.value })} />
            </label>
            <label className="field-label">Bcc
              <input className="field-input" maxLength={4500} value={editor.bcc} data-filled={Boolean(editor.bcc.trim())}
                onChange={(event) => update({ bcc: event.target.value })} />
            </label>
          </div>
        </details>}
        <details className="popup-details">
          <summary className="disclosure-heading text-sm font-semibold">Recipient context</summary>
          <div className="disclosure-content space-y-3">
            <label className="field-label">Role
              <input className="field-input" maxLength={220} value={editor.recipient.title ?? ''}
                data-filled={Boolean(editor.recipient.title?.trim())}
                onChange={(event) => update({ recipient: { ...editor.recipient, title: event.target.value } })} />
            </label>
            <label className="field-label">Company
              <input className="field-input" maxLength={180} value={editor.recipient.company ?? ''}
                data-filled={Boolean(editor.recipient.company?.trim())}
                onChange={(event) => update({ recipient: { ...editor.recipient, company: event.target.value } })} />
            </label>
            <label className="field-label">About
              <textarea className="field-input" rows={2} maxLength={1200} value={editor.recipient.about ?? ''}
                data-filled={Boolean(editor.recipient.about?.trim())}
                onChange={(event) => update({ recipient: { ...editor.recipient, about: event.target.value } })} />
            </label>
          </div>
        </details>

        {email && site && <button type="button" className="secondary-button compact-button" onClick={() => void act('OUTREACH_READ')}>
          {busy === 'OUTREACH_READ' ? 'Reading…' : site === 'linkedin' ? 'Read profile' : 'Read Gmail'}
        </button>}
      </section> : <>
      <section className="space-y-3" aria-labelledby="outreach-draft">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="outreach-draft" className="popup-title">Draft preview</h2>
            <p className="mt-0.5 truncate text-xs text-slate-600" title={email ? editor.to : editor.recipient.name}>
              {email ? 'Cold email' : editor.linkedInMode === 'note' ? 'Connection note' : 'LinkedIn message'}
              {(email ? editor.to : editor.recipient.name) && ` · ${email ? editor.to : editor.recipient.name}`}
            </p>
          </div>
          <button type="button" className="secondary-button compact-button flex-none" onClick={() => show('setup')}>Edit details</button>
        </div>
        {email && <label className="field-label">Subject
          <input className="field-input" maxLength={160} value={editor.subject} data-filled={Boolean(editor.subject.trim())}
            onChange={(event) => update({ subject: event.target.value })} />
        </label>}
        <label className="field-label">
          <span className="flex justify-between gap-2">
            {email ? 'Body' : 'Message'}
            <span className={overLimit ? 'text-red-800' : 'font-normal text-slate-500'}>{editor.body.length} / {limit}</span>
          </span>
          <textarea className="field-input font-serif text-[.9375rem] leading-relaxed" rows={5} maxLength={limit} value={editor.body}
            data-filled={Boolean(editor.body.trim())}
            placeholder="Your editable draft will appear here."
            onChange={(event) => update({ body: event.target.value })} />
        </label>
        {email && (
          <details className="popup-details" open={Boolean(editor.attachments.length)}>
            <summary className="disclosure-heading text-sm font-semibold">
              <span className="mr-auto">Attachments</span>
              <span className="text-xs font-normal text-slate-600">{editor.attachments.length} selected</span>
            </summary>
            <div className="disclosure-content space-y-2">
            {files.map((file) => (
              <label key={file.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="accent-teal-800" checked={editor.attachments.includes(file.id)}
                  disabled={!editor.attachments.includes(file.id) && editor.attachments.length >= MAX_OUTREACH_FILES + 1}
                  onChange={(event) => update({ attachments: event.target.checked ? [...editor.attachments, file.id]
                    : editor.attachments.filter((id) => id !== file.id) })} />
                <span className="break-all">{file.name}</span>
              </label>
            ))}
            {!files.length && <p className="text-sm text-slate-600">Add attachments in Options under Outreach.</p>}
            </div>
          </details>
        )}
      </section>
        <div className="draft-actions">
          <button type="button" className="primary-button flex-1" disabled={!editor.body.trim() || overLimit || site !== editor.channel}
            onClick={() => void act('OUTREACH_INSERT')}>
            {busy === 'OUTREACH_INSERT' ? 'Inserting…' : 'Insert draft'}
          </button>
          <button type="button" className="secondary-button" disabled={!editor.body.trim()} onClick={() => void copyDraft()}>Copy</button>
          <button type="button" className="secondary-button" disabled={!editor.body && !editor.subject}
            onClick={() => update({ subject: '', body: '' })}>Clear</button>
        </div>
      </>}
      </fieldset>
      <div className="mt-2 space-y-2" aria-live="polite">
        {feedback && <p className="popup-status" data-tone={feedback.error ? 'error' : 'success'}>{feedback.text}</p>}
        {editor.body.trim() && site !== editor.channel && (
          <p className="popup-status">Open {email ? 'Gmail' : 'LinkedIn'} in this tab to insert the draft.</p>
        )}
        {!feedback && editor.body.trim() && site === editor.channel && (
          <p className="popup-status">{email ? 'Review and send the draft in Gmail.' : 'Open the intended LinkedIn composer before inserting.'}</p>
        )}
      </div>
    </div>
  );
}
