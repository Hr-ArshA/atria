// @ts-check
/** @import { AtriaPlugin } from '../../src/plugin-api/types.ts' */

const STYLE = `
  nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; padding: 3px; }
  a {
    max-width: 180px; padding: 7px 12px; border-radius: 4px; overflow: hidden;
    text-decoration: none; text-overflow: ellipsis; white-space: nowrap;
  }
  a:hover { background: var(--atria-surface); }
  p { margin: 0; text-align: center; color: var(--atria-ink-soft); }
`;

const TEXTS = {
  en: { name: 'Bookmarks', empty: 'Add pages to your bookmarks bar to see them here.' },
  fa: { name: 'نشانک‌ها', empty: 'صفحه‌ها را به نوار نشانک‌ها اضافه کنید تا اینجا دیده شوند.' },
};

/** @type {AtriaPlugin} */
export default {
  async activate(atria) {
    const language = /** @type {keyof typeof TEXTS} */ (atria.language.split('-')[0]);
    const texts = TEXTS[language] ?? TEXTS.en;
    const root = atria.ui.registerWidget();
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    const bookmarks = await atria.bookmarks.list();

    const render = () => {
      const { limit } = atria.settings.get();
      if (!bookmarks.length) {
        const empty = document.createElement('p');
        empty.textContent = texts.empty;
        return root.replaceChildren(empty);
      }
      const nav = document.createElement('nav');
      nav.setAttribute('aria-label', texts.name);
      for (const { title, url } of bookmarks.slice(0, Number(limit))) {
        const link = document.createElement('a');
        link.href = url;
        link.textContent = title || new URL(url).hostname;
        link.title = url;
        link.dir = 'auto';
        link.addEventListener('click', (event) => {
          // The frame itself may not navigate, so Atria opens the page.
          event.preventDefault();
          const newTab = atria.settings.get().newTab === true || event.ctrlKey || event.metaKey;
          void atria.links.open(url, { newTab });
        });
        nav.append(link);
      }
      root.replaceChildren(nav);
    };

    render();
    atria.on('settings', render);
  },
};
