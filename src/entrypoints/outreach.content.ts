import { fillCompose, readGmailAccount } from '../content/outreach/gmail';
import { fillMessage, scrapeRecipient } from '../content/outreach/linkedin';
import { OutreachReply, PageOutreachRequest, type OutreachResult } from '../lib/messages';
import { outreachSite } from '../lib/outreach';

type Listener = Parameters<typeof chrome.runtime.onMessage.addListener>[0];

export default defineContentScript({
  registration: 'runtime',
  main() {
    const scope = globalThis as typeof globalThis & { autoApplyOutreachListener?: Listener };
    if (scope.autoApplyOutreachListener) chrome.runtime.onMessage.removeListener(scope.autoApplyOutreachListener);

    const listener: Listener = (raw: unknown, sender, reply) => {
      if (sender.id !== chrome.runtime.id || sender.tab) return;
      const parsed = PageOutreachRequest.safeParse(raw);
      if (!parsed.success) return;
      const request = parsed.data;

      async function handle(): Promise<OutreachResult> {
        if (request.type === 'READ_OUTREACH_PAGE') {
          const site = outreachSite(location.href);
          if (site === 'linkedin') {
            const recipient = scrapeRecipient(document);
            return recipient ? { kind: 'context', context: { recipient } }
              : { kind: 'error', message: 'Open the recipient’s LinkedIn profile to read it.' };
          }
          if (site === 'email') return { kind: 'context', context: { from: readGmailAccount(document) } };
          return { kind: 'error', message: 'Open Gmail or a LinkedIn profile to read this page.' };
        }
        if (request.draft.channel === 'email') {
          return { kind: 'inserted', ...await fillCompose(document, request.draft, request.files) };
        }
        return { kind: 'inserted', message: fillMessage(document, request.draft, request.recipient, request.linkedInMode) };
      }

      void handle().then(
        (result) => reply(OutreachReply.parse(result)),
        (error: unknown) => reply({ kind: 'error', message: error instanceof Error ? error.message : 'Could not fill the composer.' }),
      );
      return true;
    };
    scope.autoApplyOutreachListener = listener;
    chrome.runtime.onMessage.addListener(listener);
  },
});
