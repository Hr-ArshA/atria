/**
 * Every key Atria writes to `chrome.storage.local`. Core settings, the plugin registry, plugin
 * code, plugin settings and plugin data never share a key, so each can be replaced or removed
 * without touching the others.
 */
export const KEYS = {
  settings: 'settings',
  plugins: 'plugins',
  pluginCode: (id: string) => `plugin-code:${id}`,
  pluginConfig: (id: string) => `plugin-config:${id}`,
  pluginData: (id: string) => `plugin-data:${id}`,
  /** Which sites the plugin contacted. Kept apart from its data, so the plugin cannot change it. */
  pluginNetwork: (id: string) => `plugin-network:${id}`,
} as const;

export async function read(key: string): Promise<unknown> {
  return (await chrome.storage.local.get(key))[key];
}

export async function write(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export async function remove(...keys: string[]): Promise<void> {
  await chrome.storage.local.remove(keys);
}

/** Read-modify-write that stays correct when several new tabs are open. */
export function update<T>(key: string, change: (current: unknown) => T): Promise<T> {
  return navigator.locks.request(`atria:${key}`, async () => {
    const next = change(await read(key));
    await write(key, next);
    return next;
  });
}

/** Makes these the only stored values. Puts the old ones back if they do not fit. */
export function replaceAll(values: Record<string, unknown>): Promise<void> {
  const { local } = chrome.storage;
  return navigator.locks.request(`atria:${KEYS.settings}`, () =>
    navigator.locks.request(`atria:${KEYS.plugins}`, async () => {
      const before: Record<string, unknown> = await local.get(null);
      // First, because the old and the new values together may be more than the browser allows.
      await local.remove(Object.keys(before).filter((key) => !(key in values)));
      try {
        await local.set(values);
      } catch (error) {
        await local.remove(Object.keys(values).filter((key) => !(key in before)));
        await local.set(before);
        throw error;
      }
    }),
  );
}

type Change = { oldValue?: unknown; newValue?: unknown };

export function onStorageChange(listener: (key: string, change: Change) => void): () => void {
  const handle = (changes: Record<string, Change>, area: string) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) listener(key, change);
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}
