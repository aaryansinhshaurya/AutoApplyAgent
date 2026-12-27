import {
  ApplyPlanMessage, ApplyPlanReply, ExtractMessage, ExtractReply, type Progress,
} from '../lib/messages';
import type { Field, FillResult, Resolution } from '../lib/schema';
import { loadProfile, publishProgress } from '../lib/storage';
import { resolveFields } from './resolvers';

const CONTENT_SCRIPT = 'content-scripts/content.js';

type FrameTarget = { frameId: number; documentId?: string };

function frameAddress(frame: FrameTarget): { frameId: number } | { documentId: string } {
  return frame.documentId ? { documentId: frame.documentId } : { frameId: frame.frameId };
}

async function injectFrames(tabId: number): Promise<FrameTarget[]> {
  try {
    return await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: [CONTENT_SCRIPT],
    });
  } catch {
    // An inaccessible embedded frame may block all-frame injection on Chrome.
    return await chrome.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT] });
  }
}

function indexPlan(plan: Resolution[]): Map<number, Resolution[]> {
  const byFrame = new Map<number, Resolution[]>();
  for (const resolution of plan) {
    const frameId = Number(resolution.fieldId.split(':', 1)[0]);
    const existing = byFrame.get(frameId) ?? [];
    existing.push(resolution);
    byFrame.set(frameId, existing);
  }
  return byFrame;
}

export async function orchestrate(tabId: number, runId: string): Promise<void> {
  const progress = (stage: Progress['stage'], data: Partial<Progress> = {}) =>
    publishProgress({ type: 'PROGRESS', tabId, runId, stage, done: 0, total: 0, ...data });

  try {
    await progress('extract');
    const [profile, tab] = await Promise.all([loadProfile(), chrome.tabs.get(tabId)]);
    if (!tab.url || !/^https?:\/\//i.test(tab.url)) {
      await progress('error', { error: 'Open a job application page in Chrome.' });
      return;
    }
    if (!Object.values(profile.details).some(Boolean) && !profile.answers.length && !profile.resumeFile) {
      await progress('error', { error: 'Save your details in Profile before filling a form.' });
      return;
    }

    const frames = await injectFrames(tabId).catch(() => []);
    if (!frames.length || (await chrome.tabs.get(tabId)).url !== tab.url) {
      await progress('error', { error: 'Chrome could not access this page. Open the application and try again.' });
      return;
    }

    const extracted = await Promise.allSettled(frames.map(async (frame) => {
      const message = ExtractMessage.parse({ type: 'EXTRACT', runId, frameId: frame.frameId });
      return ExtractReply.parse(await chrome.tabs.sendMessage(tabId, message, frameAddress(frame)));
    }));
    const fields: Field[] = extracted.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
    if (extracted.every((result) => result.status === 'rejected')) {
      await progress('error', { error: 'The form changed during scanning. Try Fill again.' });
      return;
    }
    if (!fields.length) {
      await progress('done', { error: 'No visible application fields found on this step.' });
      return;
    }

    await progress('resolve', { total: fields.length });
    const plan = indexPlan(resolveFields(fields, profile));
    const resumeFields = new Set(fields.filter((field) => field.type === 'file').map((field) => field.id));

    await progress('fill', { total: fields.length });
    const results = (await Promise.all(frames.map(async (frame): Promise<FillResult[]> => {
      const resolutions = plan.get(frame.frameId) ?? [];
      if (!resolutions.length) return [];
      try {
        const includeResume = resolutions.some(({ fieldId, value }) => resumeFields.has(fieldId) && value !== null);
        const message = ApplyPlanMessage.parse({
          type: 'APPLY_PLAN',
          runId,
          resolutions,
          resume: includeResume ? profile.resumeFile : undefined,
        });
        return ApplyPlanReply.parse(await chrome.tabs.sendMessage(tabId, message, frameAddress(frame)));
      } catch {
        return resolutions.map(({ fieldId }) => ({ fieldId, status: 'failed', reason: 'Frame changed during fill' }));
      }
    }))).flat();

    await progress('done', {
      done: results.filter((result) => result.status === 'ok').length,
      total: fields.length,
      needsReview: results.filter((result) => result.reason === 'Needs review').length,
      failed: results.filter((result) => result.status === 'failed').length,
    });
  } catch {
    await progress('error', { error: 'AutoApplyAgent could not read your profile or fill this page.' });
  }
}
