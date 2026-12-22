import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addTask,
  asTasks,
  clearDone,
  moveTask,
  removeTask,
  setDone,
  setText,
  TEXT_LIMIT,
} from '../plugins/tasks/main.js';

const list = (spec: string) =>
  spec
    .split(' ')
    .map((name) => ({ id: name.replace('+', ''), text: name, done: name.endsWith('+') }));
const names = (tasks: { id: string; done: boolean }[]) =>
  tasks.map(({ id, done }) => id + (done ? '+' : '')).join(' ');

test('stored tasks are read back whole, done ones last, damaged ones left out', () => {
  const stored = [
    { id: 'a', text: 'Call Sara', done: true },
    { id: 'b', text: 'Buy milk', done: false },
    { id: 'b', text: 'A second b', done: false },
    { id: 'c', text: 42 },
    null,
    { id: 'd', text: 'x'.repeat(TEXT_LIMIT + 50), done: 'yes' },
  ];
  const tasks = asTasks(stored);
  assert.equal(names(tasks), 'b d a+');
  assert.equal(tasks[1]!.text.length, TEXT_LIMIT);
  assert.deepEqual(asTasks('not a list'), []);
});

test('a new task goes after the open ones, and an empty one is not added', () => {
  const tasks = list('a b c+');
  assert.equal(names(addTask(tasks, '  New  ', 'n')), 'a b n c+');
  assert.equal(addTask(tasks, 'New', 'n')[2]!.text, 'New');
  assert.equal(addTask(tasks, '   '), tasks);
});

test('ticking moves a task to the end, and unticking to the end of the open ones', () => {
  const tasks = list('a b c d+');
  assert.equal(names(setDone(tasks, 'a')), 'b c d+ a+');
  assert.equal(names(setDone(tasks, 'd', false)), 'a b c d');
  assert.equal(setDone(tasks, 'd'), tasks);
});

test('a task moves only among those that are done or not, as it is', () => {
  const tasks = list('a b c d+ e+');
  assert.equal(names(moveTask(tasks, 'c', 0)), 'c a b d+ e+');
  assert.equal(names(moveTask(tasks, 'a', 9)), 'b c a d+ e+');
  assert.equal(names(moveTask(tasks, 'e', 0)), 'a b c e+ d+');
});

test('text changes, removing and clearing the done ones', () => {
  const tasks = list('a b+ c');
  assert.equal(setText(tasks, 'a', 'Changed')[0]!.text, 'Changed');
  assert.equal(names(removeTask(tasks, 'a')), 'b+ c');
  assert.equal(names(clearDone(tasks)), 'a c');
});

test('hundreds of tasks stay far below the 1 MB a plugin may store', () => {
  let tasks = asTasks([]);
  for (let index = 0; index < 500; index++) tasks = addTask(tasks, 'x'.repeat(TEXT_LIMIT));
  assert.ok(JSON.stringify(tasks).length < 200 * 1024, String(JSON.stringify(tasks).length));
});
