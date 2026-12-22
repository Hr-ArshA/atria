import { LOCALES } from '../locales/index.ts';
import type { MessageKey } from './i18n.ts';

/** Where each release is described in full. */
export const RELEASES = 'https://github.com/Panahifarah/atria/releases/tag/v';

const VERSION = /^\d+\.\d+\.\d+$/;
export const isVersion = (value: unknown): value is string =>
  typeof value === 'string' && VERSION.test(value);

/** Negative when a is older than b. */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number));
  for (let index = 0; index < 3; index++) {
    const difference = x![index]! - y![index]!;
    if (difference) return difference;
  }
  return 0;
}

/** The versions that have notes: a `news.<version>` text in English, one line for each item. */
export const NEWS_VERSIONS = Object.keys(LOCALES.en)
  .flatMap((key) => (key.startsWith('news.') && isVersion(key.slice(5)) ? [key.slice(5)] : []))
  .sort(compareVersions);

/**
 * The version whose notes to show: the newest one that has notes, is no newer than this one and is
 * newer than the last one seen. Nothing on a first install, which counts as seen, and nothing for a
 * release without notes. When the last seen version is not known, which is an update from a version
 * before this existed, only the newest notes are shown, not all of them.
 */
export function newsFor(seen: string, current: string, versions = NEWS_VERSIONS): string | null {
  if (!isVersion(current)) return null;
  const candidates = versions.filter(
    (version) =>
      compareVersions(version, current) <= 0 &&
      (!isVersion(seen) || compareVersions(version, seen) > 0),
  );
  return candidates.at(-1) ?? null;
}

export const newsKey = (version: string) => `news.${version}` as MessageKey;

export const currentVersion = (): string => chrome.runtime.getManifest().version;
