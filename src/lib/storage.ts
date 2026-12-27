import { ProgressMessage, type Progress } from './messages';
import { EMPTY_PROFILE, ProfileSchema, type Profile } from './schema';

const PROFILE_STORAGE_KEY = 'profile';
const progressKey = (tabId: number) => `fill-progress:${tabId}`;

export async function loadProfile(): Promise<Profile> {
  const stored = (await chrome.storage.local.get(PROFILE_STORAGE_KEY))[PROFILE_STORAGE_KEY];
  return stored === undefined ? EMPTY_PROFILE : ProfileSchema.parse(stored);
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
