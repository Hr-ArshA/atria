// @ts-check
/** @import { AtriaPlugin, SettingValues } from '../../src/plugin-api/types.ts' */

const STYLE = `
  #root { --time: 88px; --date: 19px; text-align: center; }
  #root[data-size=small] { --time: 56px; --date: 16px; }
  #root[data-size=large] { --time: 112px; --date: 22px; }
  time { display: block; }
  .time { font-size: var(--time); font-weight: 300; line-height: 1; font-variant-numeric: tabular-nums; }
  .date { margin-top: 6px; font-size: var(--date); }
`;

/**
 * Timers stand still while the computer sleeps, and a page that stays visible meanwhile is not
 * told when it wakes up. So the clock never waits longer than this before it looks again.
 */
const MAX_WAIT = 5000;

/** @type {number | undefined} */
let timer;
/** @type {(() => void) | undefined} */
let onVisible;

/** @type {AtriaPlugin} */
export default {
  activate(atria) {
    const root = atria.ui.registerWidget();
    const style = document.createElement('style');
    style.textContent = STYLE;
    const time = document.createElement('time');
    time.className = 'time';
    const date = document.createElement('time');
    date.className = 'date';
    document.head.append(style);
    root.append(time, date);
    // Atria before 0.4 has no sizes, and the clock keeps its one size there.
    const resize = (/** @type {string | null | undefined} */ size) => {
      if (size) root.dataset.size = size;
    };
    resize(atria.widget?.size);
    atria.on('size', resize);

    /** Most looks find the text unchanged, and then the page is left alone. */
    const show = (/** @type {HTMLElement} */ element, /** @type {string} */ text) => {
      if (element.textContent !== text) element.textContent = text;
    };

    /** @param {SettingValues} settings */
    const render = (settings) => {
      const now = new Date();
      show(
        time,
        now.toLocaleTimeString(atria.language, {
          hour: 'numeric',
          minute: '2-digit',
          ...(settings.showSeconds && { second: '2-digit' }),
          ...(settings.hours !== 'auto' && {
            hourCycle: /** @type {'h12' | 'h23'} */ (settings.hours),
          }),
        }),
      );
      date.style.display = settings.showDate ? '' : 'none';
      show(
        date,
        now.toLocaleDateString(atria.language, { weekday: 'long', day: 'numeric', month: 'long' }),
      );
      // Wake up exactly when the text changes next, not on a drifting interval, or sooner.
      const step = settings.showSeconds ? 1000 : 60_000;
      clearTimeout(timer);
      timer = window.setTimeout(
        () => render(atria.settings.get()),
        Math.min(step - (Date.now() % step), MAX_WAIT),
      );
    };

    render(atria.settings.get());
    atria.on('settings', render);
    // Catch up as soon as the page is seen again, without waiting for the next look.
    onVisible = () => {
      if (document.visibilityState === 'visible') render(atria.settings.get());
    };
    document.addEventListener('visibilitychange', onVisible);
  },

  deactivate() {
    clearTimeout(timer);
    if (onVisible) document.removeEventListener('visibilitychange', onVisible);
  },
};
