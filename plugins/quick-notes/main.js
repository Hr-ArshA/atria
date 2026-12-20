// @ts-check
/** @import { AtriaPlugin } from '../../src/plugin-api/types.ts' */

const STYLE = `
  #root { padding: 3px; }
  textarea {
    display: block; width: 100%; min-height: 96px; max-height: 320px; padding: 12px 14px;
    field-sizing: content; resize: none; border: 0; border-radius: 4px;
    background: var(--atria-surface);
  }
  textarea::placeholder { color: var(--atria-ink-soft); opacity: 1; }
  p { margin: 6px 14px 0; }
`;
const SAVE_DELAY = 250;

/** Writes the pending text right away. */
let flush = async () => {};

/** @type {AtriaPlugin} */
export default {
  async activate(atria) {
    const root = atria.ui.registerWidget();
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);

    const field = document.createElement('textarea');
    field.placeholder = 'Write a note';
    field.setAttribute('aria-label', 'Quick note');
    field.dir = 'auto';
    field.value = String((await atria.storage.get('note')) ?? '');
    const problem = document.createElement('p');
    problem.setAttribute('role', 'alert');
    root.append(field);

    /** @type {number | undefined} */
    let timer;
    flush = async () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      try {
        await atria.storage.set('note', field.value);
        problem.remove();
      } catch (error) {
        problem.textContent = `Not saved. ${error instanceof Error ? error.message : error}`;
        root.append(problem);
      }
    };
    field.addEventListener('input', () => {
      clearTimeout(timer);
      timer = window.setTimeout(flush, SAVE_DELAY);
    });
    field.addEventListener('blur', flush);
    document.addEventListener('visibilitychange', flush);

    // Follow edits from other tabs, but never replace text while it is being written.
    atria.on('storage', ({ key, value }) => {
      if (key === 'note' && !document.hasFocus()) field.value = String(value ?? '');
    });
  },

  deactivate: () => flush(),
};
