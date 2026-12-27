import { ProgressMessage, type Progress } from './messages';
import { migrateProfile } from './profile';
import {
  DEFAULT_OUTREACH_SETTINGS, EMPTY_PROFILE, OutreachEditorSchema, OutreachSettingsSchema, ProfileSchema,
  type OutreachEditor, type OutreachSettings, type Profile,
} from './schema';

export const PROFILE_STORAGE_KEY = 'profile';
const progressKey = (tabId: number) => `fill-progress:${tabId}`;

export async function loadProfile(): Promise<Profile> {
  const stored = (await chrome.storage.local.get(PROFILE_STORAGE_KEY))[PROFILE_STORAGE_KEY];
  return stored === undefined ? EMPTY_PROFILE : migrateProfile(ProfileSchema.parse(stored));
}

export async function saveProfile(profile: Profile): Promise<void> {
  await chrome.storage.local.set({ [PROFILE_STORAGE_KEY]: ProfileSchema.parse(profile) });
}

export async function publishProgress(progress: Progress): Promise<void> {
  const message = ProgressMessage.parse(progress);
  await chrome.storage.session.set({ [progressKey(message.tabId)]: message });
  // The popup can close partway through a run and read session storage when reopened.
  void chrome.runtime.sendMessage(message).catch(() => {});
}

export async function loadProgress(tabId: number): Promise<Progress | undefined> {
  const key = progressKey(tabId);
  const result = ProgressMessage.safeParse((await chrome.storage.session.get(key))[key]);
  return result.success ? result.data : undefined;
}

export async function clearProgress(tabId: number): Promise<void> {
  await chrome.storage.session.remove(progressKey(tabId));
}

const OUTREACH_SETTINGS_KEY = 'outreachSettings';
const outreachEditorKey = (tabId: number) => `outreach-editor:${tabId}`;

export async function loadOutreachSettings(): Promise<OutreachSettings> {
  const stored = (await chrome.storage.local.get(OUTREACH_SETTINGS_KEY))[OUTREACH_SETTINGS_KEY];
  return stored === undefined ? DEFAULT_OUTREACH_SETTINGS : OutreachSettingsSchema.parse(stored);
}

export async function saveOutreachSettings(settings: OutreachSettings): Promise<void> {
  await chrome.storage.local.set({ [OUTREACH_SETTINGS_KEY]: OutreachSettingsSchema.parse(settings) });
}

export async function loadOutreachEditor(tabId: number): Promise<OutreachEditor | undefined> {
  const key = outreachEditorKey(tabId);
  const parsed = OutreachEditorSchema.safeParse((await chrome.storage.session.get(key))[key]);
  return parsed.success ? parsed.data : undefined;
}

export async function saveOutreachEditor(tabId: number, editor: OutreachEditor): Promise<void> {
  await chrome.storage.session.set({ [outreachEditorKey(tabId)]: OutreachEditorSchema.parse(editor) });
}

export async function clearOutreachEditor(tabId: number): Promise<void> {
  await chrome.storage.session.remove(outreachEditorKey(tabId));
}
