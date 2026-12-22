/** The rules of docs/design.md that a machine can check, for the page and the included plugins. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = ['src/sandbox/sandbox.css']
  .concat(
    readdirSync('src/ui').flatMap((file) => (file.endsWith('.css') ? [`src/ui/${file}`] : [])),
  )
  // The two files that define the values.
  .filter((path) => !path.endsWith('/tokens.css') && !path.endsWith('/scale.css'));
const plugins = readdirSync('plugins', { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? [`plugins/${entry.name}/main.js`] : [],
);
const files = css.concat(plugins);

/** Where docs/design.md allows a written color, and why. */
const CONTENT_COLORS: Record<string, RegExp> = {
  // Each tile has a color of its own, generated with one lightness, and white letters on it.
  'plugins/bookmarks/main.js': /^(white)$/,
};

const lines = function* () {
  for (const path of files) {
    const text = readFileSync(path, 'utf8');
    for (const [index, line] of text.split('\n').entries())
      yield { path, line, at: `${path}:${index + 1}` };
  }
};

test('corners come from the tokens', () => {
  const wrong = [];
  for (const { line, at } of lines()) {
    for (const [, value] of line.matchAll(/border-radius:\s*([^;`]+)/g)) {
      if (!/^(var\(--[\w-]+\)|0|1px|50%)$/.test(value!.trim())) wrong.push(`${at}: ${value}`);
    }
  }
  assert.deepEqual(
    wrong,
    [],
    'use --radius, --radius-inner or --radius-small (or --atria-radius…)',
  );
});

test('colors come from the tokens', () => {
  const wrong = [];
  for (const { path, line, at } of lines()) {
    for (const [hex] of line.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) wrong.push(`${at}: ${hex}`);
    for (const [, name] of line.matchAll(/(?:color|background|fill|stroke):\s*(white|black)\b/g)) {
      if (!CONTENT_COLORS[path]?.test(name!)) wrong.push(`${at}: ${name}`);
    }
  }
  assert.deepEqual(wrong, [], 'use a color from src/ui/tokens.css or an --atria-* variable');
});

test('every plugin color that the page passes on is defined for both grounds', () => {
  const tokens = readFileSync('src/ui/tokens.css', 'utf8');
  const sandbox = readFileSync('src/sandbox/sandbox.ts', 'utf8');
  const hooks = readFileSync('src/ui/hooks.ts', 'utf8');
  for (const [, name] of hooks.matchAll(/color\('(--ground-[\w-]+)'\)/g)) {
    const defined = tokens.match(new RegExp(`${name}:`, 'g')) ?? [];
    assert.equal(defined.length, 2, `${name} in the light and the dark ground`);
  }
  for (const [, key] of hooks.matchAll(/(\w+): color\('--ground-/g)) {
    assert.match(sandbox, new RegExp(`colors\\.${key}\\)`), `${key} reaches the plugin's CSS`);
  }
});

/** WCAG contrast between two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((start) => {
      const c = parseInt(hex.slice(start, start + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

test('ground ink, soft ink and accent are readable on every color of the default sky', () => {
  const tokens = readFileSync('src/ui/tokens.css', 'utf8');
  // Each rule of tokens.css, by its selector.
  const rules = [...tokens.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector!.replace(/\/\*[\s\S]*?\*\//g, '').trim(),
    values: Object.fromEntries(
      [...body!.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(([, name, value]) => [
        name!,
        value!.toLowerCase(),
      ]),
    ),
  }));
  const SKY = /^--(wall|sky)-/;
  let checked = 0;
  for (const scheme of ['light', 'dark'] as const) {
    // The default background has no luminance of its own, so the ground follows the theme.
    const ground = rules.find((rule) =>
      scheme === 'light'
        ? rule.selector === ':root' && rule.values['ground-ink']
        : rule.selector === ":root[data-ground='dark']",
    )!.values;
    const skies = rules.filter((rule) =>
      scheme === 'light'
        ? !rule.selector.includes('dark')
        : rule.selector.includes("data-scheme='dark'"),
    );
    for (const { selector, values } of skies)
      for (const [name, color] of Object.entries(values)) {
        if (!SKY.test(`--${name}`)) continue;
        const at = `${selector} --${name} ${color}`;
        for (const [token, needed] of [
          ['ground-ink', 4.5],
          ['ground-ink-soft', 4.5],
          ['ground-accent', 3],
        ] as const) {
          const measured = contrast(ground[token]!, color);
          assert.ok(measured >= needed, `${token} on ${at}: ${measured.toFixed(2)} < ${needed}`);
        }
        checked++;
      }
  }
  // Four walls and two sky colors in each theme, and two more for each other time of day.
  assert.equal(checked, 24);
});
