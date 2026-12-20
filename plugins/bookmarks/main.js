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

/** @type {AtriaPlugin} */
export default {
  async activate(atria) {
    const root = atria.ui.registerWidget();
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    const bookmarks = await atria.bookmarks.list();

    const render = () => {
      const { limit } = atria.settings.get();
      if (!bookmarks.length) {
        const empty = document.createElement('p');
        empty.textContent = 'Add pages to your bookmarks bar to see them here.';
        return root.replaceChildren(empty);
      }
      const nav = document.createElement('nav');
      nav.setAttribute('aria-label', 'Bookmarks');
      for (const { title, url } of bookmarks.slice(0, Number(limit))) {
        const link = document.createElement('a');
        link.href = url;
        link.textContent = title || new URL(url).hostname;
        link.title = url;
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
