import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearOf, GAP, keepClear, positionOf, rectAt, snapTo } from '../src/ui/free-layout.ts';

const page = { width: 1400, height: 900 };
const search = { left: 420, top: 420, width: 560, height: 60 };
const widget = (left: number, top: number, width = 300, height = 100) => ({
  left,
  top,
  width,
  height,
});

test('a position keeps the widget inside a page of any size', () => {
  for (const rect of [widget(0, 0), widget(1100, 800), widget(37, 611)]) {
    const position = positionOf(rect, page);
    const same = rectAt(position, rect, page);
    assert.ok(Math.abs(same.left - rect.left) < 0.1 && Math.abs(same.top - rect.top) < 0.1);
    const small = rectAt(position, rect, { width: 800, height: 600 });
    assert.ok(small.left >= 0 && small.left + 300 <= 800);
    assert.ok(small.top >= 0 && small.top + 100 <= 600);
  }
  assert.deepEqual(positionOf(widget(1100, 800), page), { x: 1, y: 1 });
  assert.deepEqual(positionOf(widget(5000, -50), page), { x: 1, y: 0 });
  // A widget as wide as the page leaves no space to share.
  assert.deepEqual(positionOf(widget(0, 0, 1400, 100), page), { x: 0, y: 0 });
});

test('a widget never covers the search bar', () => {
  const place = (rect: ReturnType<typeof widget>) => {
    const { left, top } = keepClear(rect, page, search);
    return [left, top];
  };
  assert.deepEqual(place(widget(20, 400)), [20, 400], 'beside it is fine');
  assert.deepEqual(place(widget(500, 100)), [500, 100]);
  assert.deepEqual(place(widget(500, 350)), [500, 304], 'goes above');
  assert.deepEqual(place(widget(500, 440)), [500, 496], 'goes below');
  assert.deepEqual(place(widget(500, 300, 300, 450)), [104, 300], 'too tall, so beside it');
  assert.deepEqual(place(widget(-90, 2000)), [0, 800], 'inside the page');
  assert.deepEqual(place(widget(0, 0, 1400, 900)), [0, 0], 'fits nowhere');
});

test('a widget moves to the nearest place that covers no other widget', () => {
  const clock = widget(500, 100, 400, 200);
  const place = (rect: ReturnType<typeof widget>, others = [clock]) => {
    const { left, top } = clearOf(rect, page, search, others);
    return [left, top];
  };
  assert.deepEqual(place(widget(20, 100)), [20, 100], 'away from it, it stays');
  assert.deepEqual(place(widget(940, 100)), [940, 100], 'one gap away is fine');
  // Just past the nearest side of the clock, with room between them.
  assert.deepEqual(place(widget(880, 120)), [900 + GAP, 120], 'to the right of it');
  assert.deepEqual(place(widget(300, 150)), [500 - GAP - 300, 150], 'to the left of it');
  // Below the clock, where there is still room above the search bar.
  assert.deepEqual(place(widget(550, 250, 300, 60)), [550, 300 + GAP], 'below it');
  // Too tall for that room, and no room above the clock: past the search bar.
  assert.deepEqual(place(widget(550, 250, 300, 100)), [550, 420 + 60 + 16], 'below the bar');
  // Off the page on the right, so to the left, and never onto the search bar on the way.
  const right = place(widget(1100, 100, 300, 100), [widget(1080, 50, 320, 400)]);
  assert.deepEqual(right, [1080 - GAP - 300, 100]);
  // Two widgets in the way: the place between them.
  const both = place(widget(520, 600, 300, 100), [widget(300, 600), widget(820, 600)]);
  assert.deepEqual(both, [520, 700 + GAP]);
  // Rectangles measured on the page keep their fields on the prototype, and count all the same.
  const measured = (rect: ReturnType<typeof widget>) =>
    Object.create({ ...rect, x: rect.left, y: rect.top }) as ReturnType<typeof widget>;
  const onBoth = clearOf(widget(528, 302, 300, 102), page, measured(search), [
    measured(widget(460, 270, 520, 122)),
  ]);
  assert.deepEqual([onBoth.left, onBoth.top], [528, 270 - GAP - 102], 'above the other');
  // Nowhere left, so only clear of the search bar.
  assert.deepEqual(place(widget(500, 100), [widget(0, 0, 1400, 900)]), [500, 100]);
});

test('a dragged widget snaps to lines close by, and only to those', () => {
  const others = [widget(100, 100)];
  const place = (rect: ReturnType<typeof widget>) => {
    const { rect: snapped, guides } = snapTo(rect, others, page, search);
    return [snapped.left, snapped.top, guides];
  };
  assert.deepEqual(place(widget(547, 600)), [550, 600, { x: 700 }], 'the middle of the page');
  assert.deepEqual(place(widget(800, 103)), [800, 100, { y: 100 }], 'the top of another widget');
  assert.deepEqual(place(widget(28, 873, 300, 0)), [24, 876, { x: 24, y: 876 }], 'the margins');
  assert.deepEqual(place(widget(1080, 640)), [1076, 640, { x: 1376 }], 'the right margin');
  assert.deepEqual(place(widget(985, 640)), [980, 640, { x: 980 }], 'the side of the search bar');
  assert.deepEqual(place(widget(812, 640)), [812, 640, {}], 'too far from every line');
});
