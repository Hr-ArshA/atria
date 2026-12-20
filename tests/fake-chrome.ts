/** The parts of the extension API the plugin layer uses, backed by memory. */
export const stored = new Map<string, unknown>();
export const removedPermissions: unknown[] = [];

const fake = {
  storage: {
    local: {
      get: async (key: string) =>
        stored.has(key) ? { [key]: structuredClone(stored.get(key)) } : {},
      set: async (items: object) => {
        for (const [key, value] of Object.entries(items)) stored.set(key, structuredClone(value));
      },
      remove: async (keys: string[]) => keys.forEach((key) => stored.delete(key)),
    },
  },
  permissions: { remove: async (value: unknown) => removedPermissions.push(value) },
};
Object.assign(globalThis, { chrome: fake });
