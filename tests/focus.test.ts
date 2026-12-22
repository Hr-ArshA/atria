import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asState,
  choose,
  dayOf,
  endedElsewhere,
  finish,
  lengthsFrom,
  pause,
  remaining,
  reset,
  sessionsToday,
  start,
  START,
} from '../plugins/focus-timer/main.js';

const LENGTHS = lengthsFrom({});
const NOON = new Date(2026, 11, 22, 12).getTime();
const MINUTE = 60_000;

test('the lengths come from the settings, within limits, with defaults', () => {
  assert.deepEqual(LENGTHS, { work: 25, short: 5, long: 15, longEvery: 4 });
  assert.deepEqual(lengthsFrom({ work: 50, short: 0, long: 999, longEvery: 2.6 }), {
    work: 50,
    short: 1,
    long: 60,
    longEvery: 3,
  });
});

test('the time left comes from the end time, so slow ticks in a background tab do not matter', () => {
  assert.equal(remaining(START, LENGTHS, NOON), 25 * MINUTE);
  const running = start(START, LENGTHS, NOON);
  assert.equal(running.endsAt, NOON + 25 * MINUTE);
  assert.equal(remaining(running, LENGTHS, NOON + 10 * MINUTE), 15 * MINUTE);
  assert.equal(remaining(running, LENGTHS, NOON + 99 * MINUTE), 0);
  assert.equal(start(running, LENGTHS, NOON + MINUTE), running, 'starting again changes nothing');
});

test('pause keeps what is left, and resume ends that much later', () => {
  const paused = pause(start(START, LENGTHS, NOON), NOON + 10 * MINUTE);
  assert.deepEqual([paused.endsAt, paused.left], [null, 15 * MINUTE]);
  // A longer focus in the settings does not change a paused interval.
  assert.equal(remaining(paused, lengthsFrom({ work: 50 }), NOON + 60 * MINUTE), 15 * MINUTE);
  const resumed = start(paused, LENGTHS, NOON + 60 * MINUTE);
  assert.equal(resumed.endsAt, NOON + 75 * MINUTE);
});

test('reset and another interval use the lengths as they are now', () => {
  const paused = pause(start(START, LENGTHS, NOON), NOON + MINUTE);
  assert.equal(remaining(reset(paused), lengthsFrom({ work: 40 }), NOON), 40 * MINUTE);
  const shortBreak = choose(reset(paused), 'short', NOON);
  assert.deepEqual([shortBreak.mode, shortBreak.left, shortBreak.endsAt], ['short', null, null]);
  assert.equal(remaining(shortBreak, LENGTHS, NOON), 5 * MINUTE);
});

test('each mode keeps its own time left, paused, while another one is chosen', () => {
  const running = start(START, LENGTHS, NOON);
  // Ten minutes into focus, a short break, which starts in full.
  const shortBreak = choose(running, 'short', NOON + 10 * MINUTE);
  assert.deepEqual([shortBreak.endsAt, shortBreak.left], [null, null]);
  assert.equal(remaining(shortBreak, LENGTHS, NOON + 10 * MINUTE), 5 * MINUTE);
  // Two minutes into the break, back to focus: the 15 minutes left of it, waiting to resume.
  const breakRunning = start(shortBreak, LENGTHS, NOON + 10 * MINUTE);
  const back = choose(breakRunning, 'work', NOON + 12 * MINUTE);
  assert.deepEqual([back.endsAt, back.left], [null, 15 * MINUTE]);
  assert.deepEqual(back.kept, { short: 3 * MINUTE });
  // The long break was never started, and the break goes on from 3 minutes.
  assert.equal(remaining(choose(back, 'long', NOON), LENGTHS, NOON), 15 * MINUTE);
  const again = choose(choose(back, 'long', NOON), 'short', NOON);
  assert.equal(remaining(again, LENGTHS, NOON), 3 * MINUTE);
  // Choosing the mode already shown changes nothing, and reset clears only the one shown.
  assert.equal(choose(back, 'work', NOON), back);
  assert.deepEqual(reset(back).kept, { short: 3 * MINUTE });
  assert.equal(remaining(reset(back), LENGTHS, NOON), 25 * MINUTE);
});

test('the interval after an end starts in full, even if it was left midway', () => {
  const halfBreak = pause(start(choose(START, 'short', NOON), LENGTHS, NOON), NOON + MINUTE);
  const working = start(choose(halfBreak, 'work', NOON + MINUTE), LENGTHS, NOON + MINUTE);
  assert.deepEqual(working.kept, { short: 4 * MINUTE });
  const next = finish(working, LENGTHS);
  assert.deepEqual([next.mode, next.left, next.kept], ['short', null, {}]);
});

test('after focus a break, the long one every fourth time, and after a break focus again', () => {
  let state = START;
  const modes: string[] = [];
  for (let round = 0; round < 8; round++) {
    state = finish(start(state, LENGTHS, NOON), LENGTHS);
    modes.push(state.mode);
  }
  assert.deepEqual(modes, ['short', 'work', 'short', 'work', 'short', 'work', 'long', 'work']);
  assert.equal(sessionsToday(state, NOON), 4);
  assert.equal(state.endsAt, null, 'the next interval waits to be started');
});

test('every tab that sees the end writes the same result, so a session counts once', () => {
  const running = start(START, LENGTHS, NOON);
  assert.deepEqual(finish(running, LENGTHS), finish(running, LENGTHS));
  const done = finish(running, LENGTHS);
  assert.equal(finish(done, LENGTHS), done, 'nothing more to finish');
});

test('a tab that learns of the end from another tab says it too, and only then', () => {
  const running = start(START, LENGTHS, NOON);
  const end = running.endsAt!;
  const done = finish(running, LENGTHS);
  assert.equal(endedElsewhere(running, done, LENGTHS, end + 500), true);
  // Not yet over here: another tab paused or reset it instead.
  assert.equal(
    endedElsewhere(running, pause(running, NOON + MINUTE), LENGTHS, NOON + MINUTE),
    false,
  );
  assert.equal(endedElsewhere(running, reset(running), LENGTHS, NOON + MINUTE), false);
  // Over, but another tab chose something else, or nothing was running here.
  assert.equal(endedElsewhere(running, choose(running, 'long', end), LENGTHS, end + 500), false);
  assert.equal(endedElsewhere(done, done, LENGTHS, end + 500), false);
});

test('the count starts again on a new day', () => {
  const yesterday = { ...START, sessions: 3, day: dayOf(NOON - 24 * 60 * MINUTE) };
  assert.equal(sessionsToday(yesterday, NOON), 0);
  assert.equal(finish(start(yesterday, LENGTHS, NOON), LENGTHS).sessions, 1);
});

test('a damaged stored state falls back piece by piece', () => {
  assert.deepEqual(asState(null), START);
  assert.deepEqual(
    asState({ mode: 'nap', endsAt: -5, left: 'soon', sessions: 1.5, day: 3 }),
    START,
  );
  const both = asState({ mode: 'long', endsAt: NOON, left: MINUTE, sessions: 2, day: 'x' });
  assert.deepEqual([both.mode, both.endsAt, both.left, both.sessions], ['long', NOON, null, 2]);
  const kept = asState({ ...START, kept: { work: MINUTE, short: -1, long: 'x', nap: MINUTE } });
  assert.deepEqual(kept.kept, { work: MINUTE });
  assert.deepEqual(asState({ ...START, kept: 'all' }).kept, {});
});
