// Reports which lines of src/ the browser tests ran, from what e2e/chromium.ts recorded.
//   COVERAGE=coverage/e2e npm run test:e2e && node scripts/browser-coverage.mjs coverage/e2e
// Writes Markdown: a table per file, then the lines of the interface that no test reached. It
// never fails over a percentage: the numbers are there to find untested code, not to be a target.
import { readdir, readFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { join, relative, resolve } from 'node:path';

const [folder] = process.argv.slice(2);
if (!folder) {
  console.error('Usage: node scripts/browser-coverage.mjs <folder from COVERAGE>');
  process.exit(1);
}
const BUILD = resolve('dist/e2e');

/**
 * @typedef {{startOffset: number, endOffset: number, count: number}} Range
 * @typedef {{url: string, source?: string, functions: {ranges: Range[]}[]}} Entry
 */

/** Whether each character of a script ran, as V8 counts it: inner ranges override outer ones. */
function ranCharacters(/** @type {Entry} */ entry, /** @type {number} */ length) {
  const ran = new Uint8Array(length);
  const ranges = entry.functions
    .flatMap(({ ranges }) => ranges)
    .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  for (const { startOffset, endOffset, count } of ranges) {
    ran.fill(count > 0 ? 1 : 0, startOffset, endOffset);
  }
  return ran;
}

/** @type {Map<string, {source: string, ran: Uint8Array}>} */
const scripts = new Map();
for (const file of await readdir(folder)) {
  /** @type {Entry[]} */
  const entries = JSON.parse(await readFile(join(folder, file), 'utf8'));
  for (const entry of entries) {
    const name = new URL(entry.url).pathname.slice(1);
    if (!name.endsWith('.js') || name.startsWith('plugins/') || !entry.source) continue;
    if (!scripts.has(name)) {
      const built = await readFile(join(BUILD, name), 'utf8').catch(() => '');
      scripts.set(name, { source: built, ran: new Uint8Array(built.length) });
    }
    const known = scripts.get(name);
    // Only runs of the current build: the source map belongs to it.
    if (!known || known.source !== entry.source) continue;
    const ran = ranCharacters(entry, entry.source.length);
    // A script that ran in several pages ran wherever it ran in any of them.
    for (let i = 0; i < ran.length; i++) known.ran[i] ||= ran[i] ?? 0;
  }
}
for (const [name, { ran }] of scripts) if (!ran.some(Boolean)) scripts.delete(name);
if (!scripts.size) {
  console.error(`Nothing recorded in ${folder}. Run the browser tests with COVERAGE=${folder}.`);
  process.exit(1);
}

/** For each source file, the lines that have code, and whether any of it ran. */
/** @type {Map<string, Map<number, boolean>>} */
const files = new Map();
for (const [name, { source, ran }] of scripts) {
  const map = new SourceMap(JSON.parse(await readFile(join(BUILD, `${name}.map`), 'utf8')));
  let line = 0;
  let column = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') {
      line++;
      column = 0;
      continue;
    }
    const origin = map.findEntry(line, column++);
    if (!('originalSource' in origin)) continue;
    const file = relative(process.cwd(), resolve(BUILD, origin.originalSource));
    if (!file.startsWith('src/')) continue;
    const lines = files.get(file) ?? new Map();
    lines.set(origin.originalLine + 1, (lines.get(origin.originalLine + 1) ?? false) || !!ran[i]);
    files.set(file, lines);
  }
}

const percent = (/** @type {number} */ part, /** @type {number} */ whole) =>
  `${((100 * part) / whole).toFixed(1)}%`;
/** Turns 3, 4, 5, 9 into "3–5, 9". */
function spans(/** @type {number[]} */ numbers) {
  /** @type {string[]} */
  const parts = [];
  for (let i = 0; i < numbers.length; i++) {
    const start = numbers[i] ?? 0;
    while (numbers[i + 1] === (numbers[i] ?? 0) + 1) i++;
    parts.push(start === numbers[i] ? `${start}` : `${start}–${numbers[i]}`);
  }
  return parts.join(', ');
}

const rows = [...files].sort(([a], [b]) => a.localeCompare(b));
let total = 0;
let covered = 0;
const table = rows.map(([file, lines]) => {
  const ran = [...lines.values()].filter(Boolean).length;
  total += lines.size;
  covered += ran;
  return `| \`${file}\` | ${ran} / ${lines.size} | ${percent(ran, lines.size)} |`;
});
const missed = rows
  .filter(([file]) => file.startsWith('src/ui/'))
  .map(([file, lines]) => {
    const numbers = [...lines].filter(([, ran]) => !ran).map(([number]) => number);
    return numbers.sort((a, b) => a - b).length ? `- \`${file}\`: ${spans(numbers)}` : '';
  })
  .filter(Boolean);

console.log(`## Browser test coverage

Lines of \`src/\` that ran in the Chromium tests: **${covered} / ${total} (${percent(covered, total)})**.
Plugins run in their own frames and are not counted here.

| File | Lines | |
| ---- | ----: | --: |
${table.join('\n')}

### Interface lines no browser test reaches

${missed.length ? missed.join('\n') : 'None.'}`);
