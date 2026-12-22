import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cornerHeights, fitsBeside, placeSize, type Places } from '../src/ui/page-layout.ts';

const none = { width: 0, height: 0 };
const places = (over: Partial<Places>): Places => ({
  'top-left': none,
  'top-right': none,
  'bottom-left': none,
  'bottom-right': none,
  middle: 560,
  ...over,
});
const calendar = { width: 308, height: 320 };
const tasks = { width: 300, height: 480 };

test('the corners fit beside the search bar on a wide page, not on a narrow one', () => {
  const corners = places({ 'top-right': calendar, 'bottom-left': tasks });
  assert.equal(fitsBeside({ width: 1440, height: 900 }, corners), true);
  assert.equal(fitsBeside({ width: 1024, height: 768 }, corners), false);
  // A wider widget above the search bar leaves less room beside it.
  assert.equal(fitsBeside({ width: 1280, height: 720 }, { ...corners, middle: 640 }), false);
  // Empty corners need no room at all.
  assert.equal(fitsBeside({ width: 800, height: 600 }, places({})), true);
});

test('two corners on one side that do not fit above each other share it', () => {
  // They fit: nothing scrolls.
  const right = places({ 'top-right': calendar, 'bottom-right': tasks });
  assert.deepEqual(cornerHeights({ width: 1920, height: 1080 }, right), {});
  // 720 high, less 24 above, 76 for the settings button and 16 between: 604 for both. The
  // calendar stays whole and the tasks scroll in the rest.
  assert.deepEqual(cornerHeights({ width: 1280, height: 720 }, right), { 'bottom-right': 284 });
  // The shorter one stays whole whichever corner it is in.
  const swapped = places({ 'top-left': tasks, 'bottom-left': calendar });
  assert.deepEqual(cornerHeights({ width: 1280, height: 720 }, swapped), { 'top-left': 336 });
  // With too little left for the other one, both scroll in half each.
  const tall = { width: 300, height: 500 };
  const both = places({ 'top-left': tall, 'bottom-left': tall });
  assert.deepEqual(cornerHeights({ width: 1280, height: 720 }, both), {
    'top-left': 328,
    'bottom-left': 328,
  });
  // A corner on its own that is taller than the window scrolls in all of it.
  const alone = places({ 'top-left': tasks });
  assert.deepEqual(cornerHeights({ width: 1280, height: 500 }, alone), { 'top-left': 452 });
});

test('a place is as wide as its widest widget and as tall as all of them', () => {
  assert.deepEqual(placeSize([]), none);
  assert.deepEqual(placeSize([calendar, tasks]), { width: 308, height: 320 + 16 + 480 });
});
