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
const TEXTS = {
  en: { label: 'Quick note', placeholder: 'Write a note', failed: 'Not saved.' },
  fa: { label: 'یادداشت سریع', placeholder: 'یادداشتی بنویسید', failed: 'ذخیره نشد.' },
};

/** Writes the pending text right away. */
let flush = async () => {};

/** @type {AtriaPlugin} */
export default {
  async activate(atria) {
    const language = /** @type {keyof typeof TEXTS} */ (atria.language.split('-')[0]);
    const texts = TEXTS[language] ?? TEXTS.en;
    const root = atria.ui.registerWidget();
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);

    const field = document.createElement('textarea');
    field.placeholder = texts.placeholder;
    field.setAttribute('aria-label', texts.label);
    // An empty field with "auto" would always start on the left.
    const follow = () => (field.dir = field.value ? 'auto' : '');
    field.value = String((await atria.storage.get('note')) ?? '');
    follow();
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
        problem.textContent = `${texts.failed} ${error instanceof Error ? error.message : error}`;
        root.append(problem);
      }
    };
    field.addEventListener('input', () => {
      follow();
      clearTimeout(timer);
      timer = window.setTimeout(flush, SAVE_DELAY);
    });
    field.addEventListener('blur', flush);
    document.addEventListener('visibilitychange', flush);

    // Follow edits from other tabs, but never replace text while it is being written.
    atria.on('storage', ({ key, value }) => {
      if (key !== 'note' || document.hasFocus()) return;
      field.value = String(value ?? '');
      follow();
    });
  },

  deactivate: () => flush(),
};
