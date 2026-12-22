import { DEFAULT_SETTINGS } from './settings.ts';
import { KEYS } from './storage.ts';

/**
 * Asks for the welcome if Atria has nothing stored at all, which is a new install. An update, a
 * restored backup or any change the user made leaves something stored, so none of those see it.
 * The setting then shows it in every open tab until it is closed.
 */
export function markFirstRun(): Promise<boolean> {
  return navigator.locks.request(`atria:${KEYS.settings}`, async () => {
    const everything: Record<string, unknown> = await chrome.storage.local.get(null);
    if (Object.keys(everything).length > 0) return false;
    // What is new is for people who updated; a new install has seen this version already.
    const seenVersion = chrome.runtime.getManifest().version;
    await chrome.storage.local.set({
      [KEYS.settings]: { ...DEFAULT_SETTINGS, welcome: true, seenVersion },
    });
    return true;
  });
}
