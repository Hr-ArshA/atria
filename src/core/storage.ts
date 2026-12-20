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

type Change = { oldValue?: unknown; newValue?: unknown };

export function onStorageChange(listener: (key: string, change: Change) => void): () => void {
  const handle = (changes: Record<string, Change>, area: string) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) listener(key, change);
  };
  chrome.storage.onChanged.addListener(handle);
  return () => chrome.storage.onChanged.removeListener(handle);
}
