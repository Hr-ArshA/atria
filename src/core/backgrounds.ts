import type { BackgroundImage, BackgroundSettings, Rotation } from './settings.ts';

/** All the user's images, the first one first, or none. */
export function imagesOf(background: BackgroundSettings): BackgroundImage[] {
  const { imageId, imageLuminance, imageOpacity, fit, position, more } = background;
  if (!imageId) return [];
  return [
    { id: imageId, luminance: imageLuminance, opacity: imageOpacity, fit, position },
    ...more,
  ];
}

/** The settings for this list of images: the first in the old fields, the rest after it. */
export function withImages(images: BackgroundImage[]): Partial<BackgroundSettings> {
  const [first, ...more] = images;
  if (!first) return { imageId: null, more: [] };
  return {
    imageId: first.id,
    imageLuminance: first.luminance,
    imageOpacity: first.opacity,
    fit: first.fit,
    position: first.position,
    more,
  };
}

const DAY = 24 * 60 * 60_000;

/** Days since 1970 on this computer's calendar, so that the image changes at local midnight. */
export const localDay = (now: number) =>
  Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / DAY);

/** Which of `count` images to show. */
export function shownIndex(rotate: Rotation, count: number, now: number, seed: number): number {
  if (count <= 1 || rotate === 'off') return 0;
  return (rotate === 'daily' ? localDay(now) : seed) % count;
}

const SEED_KEY = 'atria:tab';
const COUNT_KEY = 'atria:tabs';

/**
 * A number of its own for each tab, one more than the tab before, so that each new tab shows the
 * next image. It is kept in sessionStorage, which belongs to one tab, so a reload keeps the image and
 * the first paint and the page agree on it without waiting for anything.
 */
export function tabSeed(): number {
  const stored = Number(sessionStorage.getItem(SEED_KEY));
  if (Number.isInteger(stored) && stored > 0) return stored;
  const last = Number(localStorage.getItem(COUNT_KEY));
  const seed = Number.isInteger(last) && last > 0 && last < 2 ** 31 ? last + 1 : 1;
  localStorage.setItem(COUNT_KEY, String(seed));
  sessionStorage.setItem(SEED_KEY, String(seed));
  return seed;
}
