import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imagesOf, localDay, shownIndex, tabSeed, withImages } from '../src/core/backgrounds.ts';
import { cachedPaint, cachePaint, paintFrom } from '../src/core/paint.ts';
import { MAX_IMAGES, normalizeSettings } from '../src/core/settings.ts';

function storage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  };
}
const local = storage();
Object.assign(globalThis, { localStorage: local, sessionStorage: storage() });

const image = (id: string, luminance = 0.5) => ({
  id,
  luminance,
  opacity: 1,
  fit: 'cover' as const,
  position: { x: 50, y: 50 },
});

test('settings from 0.3, with one image, read as a list of one', () => {
  const { background } = normalizeSettings({
    background: { kind: 'image', imageId: 'a', imageLuminance: 0.2, fit: 'tile' },
  });
  assert.deepEqual(background.more, []);
  assert.equal(background.rotate, 'off');
  assert.deepEqual(imagesOf(background), [
    { id: 'a', luminance: 0.2, opacity: 1, fit: 'tile', position: { x: 50, y: 50 } },
  ]);
});

test('the first image stays where 0.3 reads it, the rest come after it', () => {
  const list = [image('a', 0.1), { ...image('b'), fit: 'contain' as const }, image('c')];
  const background = normalizeSettings({
    background: { kind: 'image', ...withImages(list), rotate: 'daily' },
  }).background;
  assert.equal(background.imageId, 'a');
  assert.equal(background.imageLuminance, 0.1);
  assert.deepEqual(imagesOf(background), list);
  assert.deepEqual(withImages([]), { imageId: null, more: [] });
});

test('stored images are checked: no repeats, no damage, no more than the limit', () => {
  const more = [
    image('a'),
    image('b'),
    image('b'),
    { id: 7 },
    'c',
    { ...image('c'), luminance: 9, fit: 'huge', position: { x: -1 } },
    ...['d', 'e', 'f', 'g'].map((id) => image(id)),
  ];
  const { background } = normalizeSettings({ background: { kind: 'image', imageId: 'a', more } });
  assert.deepEqual(
    imagesOf(background).map(({ id }) => id),
    ['a', 'b', 'c', 'd', 'e'],
  );
  assert.equal(imagesOf(background).length, MAX_IMAGES);
  // Out of range is held at the edge, as for the other settings; an unknown size is the default.
  assert.deepEqual(background.more[1], { ...image('c', 1), position: { x: 0, y: 50 } });
  // Without a first image there are no others either.
  assert.deepEqual(normalizeSettings({ background: { more } }).background.more, []);
});

test('the image shown: the first, one per day from local midnight, or one per tab', () => {
  const noon = new Date(2026, 11, 22, 12).getTime();
  assert.equal(shownIndex('off', 3, noon, 5), 0);
  assert.equal(shownIndex('tab', 1, noon, 5), 0);
  assert.equal(shownIndex('tab', 3, noon, 5), 2);
  const today = shownIndex('daily', 3, noon, 0);
  assert.equal(shownIndex('daily', 3, new Date(2026, 11, 22, 0, 0).getTime(), 0), today);
  assert.equal(shownIndex('daily', 3, new Date(2026, 11, 22, 23, 59).getTime(), 0), today);
  assert.equal(shownIndex('daily', 3, new Date(2026, 11, 23, 0, 0).getTime(), 0), (today + 1) % 3);
  assert.equal(localDay(new Date(2026, 11, 23, 0, 0).getTime()) - localDay(noon), 1);
});

test('each new tab takes the next number and keeps it when reloaded', () => {
  const first = tabSeed();
  assert.equal(tabSeed(), first, 'the same tab');
  Object.assign(globalThis, { sessionStorage: storage() });
  assert.equal(tabSeed(), first + 1, 'a new tab');
  local.items.set('atria:tabs', 'nonsense');
  Object.assign(globalThis, { sessionStorage: storage() });
  assert.equal(tabSeed(), 1);
});

test("the cached look knows each image's brightness, so a new tab paints the right ink", () => {
  const settings = normalizeSettings({
    background: {
      kind: 'image',
      color: '#000000',
      ...withImages([image('a', 0.9), image('b', 0.1)]),
      rotate: 'tab',
    },
  });
  const paint = paintFrom(settings);
  assert.deepEqual(paint.images, [0.9, 0.1]);
  assert.equal(paint.rotate, 'tab');
  assert.equal(paint.luminance, 0.9);
  cachePaint(paint);
  assert.deepEqual(cachedPaint(), paint);
  // One image needs no list, as before.
  const one = paintFrom(normalizeSettings({ background: { kind: 'image', imageId: 'a' } }));
  assert.equal('images' in one, false);
  for (const damaged of [
    { images: [0.9, 2] },
    { images: 'no' },
    { images: [0.1, 0.2], rotate: 'hourly' },
    { images: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1], rotate: 'tab' },
  ]) {
    local.items.set('atria:paint', JSON.stringify({ ...paint, ...damaged }));
    assert.equal(cachedPaint(), null, JSON.stringify(damaged));
  }
});
