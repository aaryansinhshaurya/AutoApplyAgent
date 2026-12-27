import {
  ApplyPlanMessage, ApplyPlanReply, ContextMessage, ContextReply, ExtractMessage, ExtractReply, type Progress,
} from '../lib/messages';
import { writeTrace } from '../lib/db';
import { defaultResume } from '../lib/profile';
import type { Field, FillResult, Resolution, Trace } from '../lib/schema';
import { loadProfile, publishProgress } from '../lib/storage';
import { resolveFields } from './resolvers';
import { getLLMCandidates, resolveWithLLM } from './resolvers/llm';
import { configuredProviders } from './providers/complete';
import { loadProviderSettings } from './providers/types';
import { rememberSuccessfulMappings, traceUrl } from './resolvers/cache';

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
    // An unrelated or restricted iframe can block a single all-frame injection.
    const frames = await chrome.webNavigation.getAllFrames({ tabId }).catch(() => []);
    const frameIds = [0, ...(frames ?? []).filter(({ frameId, url }) => frameId !== 0 &&
      /^(?:https?:\/\/|about:(?:blank|srcdoc)$)/i.test(url)).map(({ frameId }) => frameId)];
    const injected = await Promise.allSettled(frameIds.map((frameId) => chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] }, files: [CONTENT_SCRIPT],
    })));
    return injected.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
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

async function readJobDescription(tabId: number, runId: string, frames: FrameTarget[], candidates: Field[]): Promise<string> {
  const frameIds = new Set(candidates.map(({ frameId }) => frameId));
  frameIds.add(0);
  const message = ContextMessage.parse({ type: 'EXTRACT_CONTEXT', runId });
  const responses = await Promise.allSettled(frames.filter(({ frameId }) => frameIds.has(frameId)).map(async (frame) =>
    ContextReply.parse(await chrome.tabs.sendMessage(tabId, message, frameAddress(frame))),
  ));
  return responses.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
    .sort((left, right) => right.length - left.length)[0] ?? '';
}

export async function orchestrate(tabId: number, runId: string, resumeId?: string): Promise<void> {
  const trace: Trace = {
    id: runId,
    tabId,
    url: '',
    adapter: 'None',
    ts: Date.now(),
    fields: [],
    bySource: { cache: 0, rules: 0, embedding: 0, llm: 0, unresolved: 0 },
    llm: { calls: 0, ms: 0, retries: 0 },
    fillResults: [],
    errors: [],
  };
  let traced = false;
  const progress = (stage: Progress['stage'], data: Partial<Progress> = {}) => {
    if (data.error) trace.errors.push(data.error);
    return publishProgress({ type: 'PROGRESS', tabId, runId, stage, done: 0, total: 0, ...data });
  };

  try {
    await progress('extract');
    const [savedProfile, tab] = await Promise.all([loadProfile(), chrome.tabs.get(tabId)]);
    if (!tab.url || !/^https?:\/\//i.test(tab.url)) {
      await progress('error', { error: 'Open a job application page in Chrome.' });
      return;
    }
    trace.url = traceUrl(tab.url);
    if (resumeId && !savedProfile.resumes.some(({ id }) => id === resumeId)) {
      await progress('error', { error: 'The selected resume was removed. Reopen AutoApplyAgent and choose another resume.' });
      return;
    }
    const profile = resumeId ? { ...savedProfile, defaultResumeId: resumeId } : savedProfile;
    const resume = defaultResume(profile);
    if (!Object.values(profile.details).some(Boolean) && !profile.answers.length && !profile.education.length &&
        !profile.workHistory.length && !profile.workModes?.length && !profile.relocation &&
        !resume?.file && !resume?.text.trim() && !resume?.url && !profile.projectsText.trim()) {
      await progress('error', { error: 'Save your details in Profile before filling a form.' });
      return;
    }

    let frames = await injectFrames(tabId).catch(() => []);
    if (!frames.length || (await chrome.tabs.get(tabId)).url !== tab.url) {
      await progress('error', { error: 'Chrome could not access this page. Open the application and try again.' });
      return;
    }

    const scan = () => Promise.allSettled(frames.map(async (frame) => {
      const message = ExtractMessage.parse({ type: 'EXTRACT', runId, frameId: frame.frameId });
      return ExtractReply.parse(await chrome.tabs.sendMessage(tabId, message, frameAddress(frame)));
    }));
    let extracted = await scan();
    for (const wait of [250, 550, 900]) {
      if (extracted.every((result) => result.status === 'rejected') ||
          extracted.some((result) => result.status === 'fulfilled' && result.value.length)) break;
      await new Promise<void>((resolve) => setTimeout(resolve, wait));
      const ready = await injectFrames(tabId).catch(() => []);
      if (ready.length) frames = ready;
      extracted = await scan();
    }
    const fields: Field[] = extracted.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
    trace.fields = fields;
    if (fields.length) trace.adapter = [...new Set(fields.map(({ adapter }) => adapter))].join(', ');
    if (extracted.every((result) => result.status === 'rejected')) {
      await progress('error', { error: 'The form changed during scanning. Try Fill again.' });
      return;
    }
    if (!fields.length) {
      await progress('done', { error: 'No visible application fields found on this step.' });
      return;
    }

    await progress('resolve', { total: fields.length });
    const baseline = await resolveFields(fields, profile);
    let resolutions = baseline.resolutions;
    const candidates = getLLMCandidates(fields, resolutions);
    if (candidates.length) {
      const settings = await loadProviderSettings().catch(() => undefined);
      const providers = settings ? configuredProviders(settings) : [];
      if (providers.length) {
        await progress('generate', { total: candidates.length });
        const jobDescription = await readJobDescription(tabId, runId, frames, candidates);
        const ai = await resolveWithLLM(candidates, profile, jobDescription, providers).catch(() => ({
          resolutions: [],
          stats: { calls: 0, ms: 0, retries: 0 },
          notice: 'AI drafting was unavailable.',
        }));
        const drafted = new Map(ai.resolutions.map((resolution) => [resolution.fieldId, resolution]));
        resolutions = resolutions.map((resolution) => drafted.get(resolution.fieldId) ?? resolution);
        trace.llm = ai.stats;
        if (ai.notice) trace.errors.push(ai.notice);
      } else if (!settings) {
        trace.errors.push('Could not load AI provider settings.');
      }
    }
    const existing = new Set(fields.filter(({ occupied }) => occupied).map(({ id }) => id));
    for (const resolution of resolutions) {
      if (!existing.has(resolution.fieldId)) trace.bySource[resolution.source] += 1;
    }
    if ((await chrome.tabs.get(tabId)).url !== tab.url) {
      await progress('error', { error: 'The tab changed during autofill. Click Fill on the current application.' });
      return;
    }
    const plan = indexPlan(resolutions);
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
          resume: includeResume ? resume?.file : undefined,
        });
        return ApplyPlanReply.parse(await chrome.tabs.sendMessage(tabId, message, frameAddress(frame)));
      } catch {
        return resolutions.map(({ fieldId }) => ({ fieldId, status: 'failed', reason: 'Frame changed during fill' }));
      }
    }))).flat();
    trace.fillResults = results;
    await writeTrace(trace).then(() => { traced = true; }, () => {});
    await rememberSuccessfulMappings(baseline.hashes, fields, resolutions, results).catch(() => {});

    await progress('done', {
      done: results.filter((result) => result.status === 'ok').length,
      total: fields.length,
    });
  } catch {
    await progress('error', { error: 'AutoApplyAgent could not read your profile or fill this page.' });
  } finally {
    if (!traced) await writeTrace(trace).catch(() => {});
  }
}
