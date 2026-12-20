/** `browser` hands the query to the browser's own default engine; `custom` uses the user's URL.
 * Those two have no name of their own. */
export const ENGINES = {
  browser: { name: null, url: null },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
  startpage: { name: 'Startpage', url: 'https://www.startpage.com/sp/search?query=%s' },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
  kagi: { name: 'Kagi', url: 'https://kagi.com/search?q=%s' },
  custom: { name: null, url: null },
} as const satisfies Record<string, { name: string | null; url: string | null }>;

export type EngineId = keyof typeof ENGINES;

export const ENGINE_IDS = Object.keys(ENGINES) as EngineId[];

/** A usable template is an http(s) URL that contains `%s` where the query goes. */
export function isSearchTemplate(value: unknown): value is string {
  if (typeof value !== 'string' || !value.includes('%s')) return false;
  const url = URL.parse(value.replaceAll('%s', 'query'));
  return url?.protocol === 'https:' || url?.protocol === 'http:';
}

/** Returns null when the browser's default engine should handle the query. */
export function buildSearchUrl(engine: EngineId, customUrl: string, query: string): string | null {
  const template = engine === 'custom' ? customUrl : ENGINES[engine].url;
  return template ? template.replaceAll('%s', () => encodeURIComponent(query)) : null;
}
