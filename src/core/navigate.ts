import { buildSearchUrl } from './engines.ts';
import { resolveInput } from './search.ts';
import type { Settings } from './settings.ts';

export async function openUrl(url: string, newTab: boolean): Promise<void> {
  if (newTab) await chrome.tabs.create({ url });
  else location.assign(url);
}

/** Opens the address or runs the search the user typed. */
export async function submitSearch(
  text: string,
  search: Settings['search'],
  forceNewTab: boolean,
): Promise<void> {
  const intent = resolveInput(text);
  if (!intent) return;
  const newTab = forceNewTab || search.newTab;

  if (intent.kind === 'url') return openUrl(intent.url, newTab);

  const url = globalThis.STORE_EDITION
    ? null
    : buildSearchUrl(search.engine, search.customUrl, intent.query);
  if (url) return openUrl(url, newTab);
  await chrome.search.query({
    text: intent.query,
    disposition: newTab ? 'NEW_TAB' : 'CURRENT_TAB',
  });
}
