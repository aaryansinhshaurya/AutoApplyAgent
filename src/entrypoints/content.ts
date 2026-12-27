import { detectAdapter } from '../content/adapters/registry';
import { extractJobDescription, isOccupied, type FieldTarget } from '../content/extract';
import { highlight } from '../content/highlight';
import { watchCorrection } from '../content/learn';
import { ApplyPlanReply, ContentMessage, ContextReply, ExtractReply } from '../lib/messages';
import { MIN_FILL_CONFIDENCE, type FillResult } from '../lib/schema';

type Listener = Parameters<typeof chrome.runtime.onMessage.addListener>[0];

export default defineContentScript({
  registration: 'runtime',
  allFrames: true,
  main() {
    const adapter = detectAdapter(document);
    let scan: { runId: string; targets: Map<string, FieldTarget> } | undefined;
    const scope = globalThis as typeof globalThis & { autoApplyAgentCleanup?: () => void };
    let corrections = new AbortController();

    const listener: Listener = (raw: unknown, sender, reply) => {
      if (sender.id !== chrome.runtime.id) return;
      const parsed = ContentMessage.safeParse(raw);
      if (!parsed.success) return;
      const message = parsed.data;

      if (message.type === 'EXTRACT') {
        corrections.abort();
        corrections = new AbortController();
        const targets = adapter.extract(document, message.frameId);
        scan = { runId: message.runId, targets: new Map(targets.map((target) => [target.field.id, target])) };
        reply(ExtractReply.parse(targets.map(({ field }) => field)));
        return;
      }

      if (message.type === 'EXTRACT_CONTEXT') {
        reply(ContextReply.parse(scan?.runId === message.runId ? extractJobDescription(document) : ''));
        return;
      }

      const targets = scan?.runId === message.runId ? scan.targets : undefined;
      scan = undefined;
      const correctionSignal = corrections.signal;
      void (async () => {
        const results: FillResult[] = [];
        for (const resolution of message.resolutions) {
          const fieldId = resolution.fieldId;
          const target = targets?.get(fieldId);
          if (!target?.control.isConnected) {
            results.push({ fieldId, status: 'failed', reason: 'Field changed after the scan' });
            continue;
          }
          if (isOccupied(target)) {
            results.push({ fieldId, status: 'skipped', reason: 'Existing answer' });
            continue;
          }

          try {
            const result: FillResult = resolution.confidence >= MIN_FILL_CONFIDENCE && resolution.value !== null
              ? await adapter.fill(target, resolution.value, target.field.type === 'file' ? message.resume : undefined)
              : { fieldId, status: 'skipped', reason: 'Needs review' };
            if (result.reason !== 'Existing answer') {
              const state = result.status === 'ok' && resolution.source !== 'unresolved' ? resolution.source : 'review';
              highlight(target.fileAnchor ?? target.control, state);
            }
            results.push(result.status === 'ok' ? { ...result, source: resolution.source } : result);
          } catch {
            highlight(target.control, 'review');
            results.push({ fieldId, status: 'failed', reason: 'Could not fill this field' });
          }
        }
        for (const result of results) {
          const target = targets?.get(result.fieldId);
          if (result.status === 'ok' && target) watchCorrection(target, message.runId, correctionSignal);
        }
        reply(ApplyPlanReply.parse(results));
      })();
      return true;
    };

    // A toolbar action re-injects this script. Keep one receiver in each frame.
    scope.autoApplyAgentCleanup?.();
    scope.autoApplyAgentCleanup = () => {
      corrections.abort();
      chrome.runtime.onMessage.removeListener(listener);
    };
    chrome.runtime.onMessage.addListener(listener);
  },
});
