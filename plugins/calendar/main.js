// @ts-check
/** @import { AtriaPlugin } from '../../src/plugin-api/types.ts' */

const STYLE = `
  #root {
    padding: 12px; border-radius: var(--atria-radius); background: var(--atria-surface);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--atria-line) 50%, transparent);
  }
  header { display: flex; align-items: center; gap: 4px; padding-inline-start: 6px; }
  hgroup { margin-inline-end: auto; min-width: 0; }
  h2 { margin: 0; font-size: 17px; font-weight: 500; line-height: 1.25; }
  hgroup p, footer { margin: 0; font-size: 14px; color: var(--atria-ink-soft); }
  footer { margin-top: 6px; padding-inline-start: 6px; }
  button {
    display: grid; place-items: center; border: none; border-radius: var(--atria-radius); padding: 0;
    background: none; min-width: 30px; height: 30px; cursor: pointer;
  }
  button:hover { background: var(--atria-surface); }
  .today { padding: 0 9px; border: 1px solid var(--atria-line); border-radius: var(--atria-radius); font-size: 14px; }
  .arrow::before {
    content: ''; width: 8px; height: 8px; transform: rotate(45deg);
    border-block-start: 1.5px solid; border-inline-end: 1.5px solid;
  }
  .arrow:dir(rtl)::before { transform: rotate(-45deg); }
  .previous { transform: rotate(180deg); }
  table { margin-top: 10px; width: 100%; table-layout: fixed; border-spacing: 0; }
  th { font-size: 14px; font-weight: 500; color: var(--atria-ink-soft); padding: 4px 0 8px; }
  td { padding: 1px 0; text-align: center; font-variant-numeric: tabular-nums; }
  td span { display: inline-grid; place-items: center; width: min(29px, 100%); height: 29px; border-radius: var(--atria-radius-inner); }
  td [aria-hidden] { opacity: .38; }
  td[title]:hover span { background: var(--atria-surface); }
  .weekend, .weekend span { color: var(--atria-accent); }
  td[aria-current] span, td[aria-current]:hover span {
    background: var(--atria-accent); color: var(--atria-on-accent); font-weight: 600;
    outline: 1px solid transparent;
  }
`;

const TEXTS = {
  en: { today: 'Today', previous: 'Previous month', next: 'Next month', todayIs: 'Today: {date}' },
  fa: { today: 'امروز', previous: 'ماه قبل', next: 'ماه بعد', todayIs: 'امروز: {date}' },
};

/** Use local calendar days, not 24-hour intervals, across changes in daylight saving time. */
function shift(/** @type {Date} */ date, /** @type {number} */ days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

/** Let Intl handle both calendars' leap years. From the first, 31 days always reach the next month. */
export function monthOf(/** @type {Date} */ date, /** @type {string} */ calendar) {
  const number = new Intl.DateTimeFormat('en', { calendar, day: 'numeric' });
  const day = (/** @type {Date} */ value) => Number(number.format(value));
  const start = (/** @type {Date} */ value) => shift(value, 1 - day(value));
  const first = start(date);
  const next = start(shift(first, 31));
  return { first, next };
}

/** @typedef {{firstDay: number, weekend?: number[]}} WeekInfo */

/** @type {() => void} */
let stop;

/** @type {AtriaPlugin} */
export default {
  activate(atria) {
    const { language } = atria;
    const persian = language.split('-')[0] === 'fa';
    const texts = persian ? TEXTS.fa : TEXTS.en;
    const defaultCalendar = persian ? 'persian' : 'gregory';
    // Intl uses 7 for Sunday, Date uses 0. Some browsers expose weekInfo as a property.
    const locale = /** @type {{getWeekInfo?(): WeekInfo, weekInfo?: WeekInfo}} */ (
      new Intl.Locale(language)
    );
    const week = locale.getWeekInfo?.() ?? locale.weekInfo;
    const weekStart = week ? week.firstDay % 7 : persian ? 6 : 0;
    // Friday in Iran, Saturday and Sunday in most other places, from the same region data.
    const weekend = new Set((week?.weekend ?? (persian ? [5] : [6, 7])).map((day) => day % 7));
    const root = atria.ui.registerWidget();
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);

    const header = document.createElement('header');
    const title = document.createElement('h2');
    title.id = 'month';
    // The months of the other calendar that this one spans, such as Azar – Dey for December.
    const subtitle = document.createElement('p');
    const titles = document.createElement('hgroup');
    titles.setAttribute('aria-live', 'polite');
    titles.append(title, subtitle);
    const today = document.createElement('button');
    today.textContent = texts.today;
    today.className = 'today';
    const previous = document.createElement('button');
    previous.className = 'arrow previous';
    previous.ariaLabel = texts.previous;
    const next = document.createElement('button');
    next.className = 'arrow';
    next.ariaLabel = texts.next;
    header.append(titles, today, previous, next);
    const table = document.createElement('table');
    table.setAttribute('aria-labelledby', title.id);
    // Today in the other calendar, shown, not only on hover, so keyboards and touch screens get it.
    const footer = document.createElement('footer');
    root.append(header, table, footer);

    const short = new Intl.DateTimeFormat(language, { weekday: persian ? 'narrow' : 'short' });
    const long = new Intl.DateTimeFormat(language, { weekday: 'long' });
    // A null cursor follows today, even when the month turns while the tab is open.
    /** @type {Date | null} */
    let cursor = null;
    let timer = 0;
    let rendered = '';
    const render = () => {
      const settings = atria.settings.get();
      const calendar = settings.calendar === 'auto' ? defaultCalendar : String(settings.calendar);
      const start = settings.weekStart === 'auto' ? weekStart : Number(settings.weekStart);
      const now = new Date();
      rendered = now.toDateString();
      const month = monthOf(cursor ?? now, calendar);
      const offset = (month.first.getDay() - start + 7) % 7;
      title.textContent = month.first.toLocaleDateString(language, {
        calendar,
        month: 'long',
        year: 'numeric',
      });
      const otherCalendar = calendar === 'persian' ? 'gregory' : 'persian';
      subtitle.textContent = new Intl.DateTimeFormat(language, {
        calendar: otherCalendar,
        month: 'long',
        year: 'numeric',
      }).formatRange(month.first, shift(month.next, -1));
      const other = new Intl.DateTimeFormat(language, {
        calendar: otherCalendar,
        dateStyle: 'long',
      });
      footer.textContent = texts.todayIs.replace('{date}', other.format(now));
      previous.onclick = () => browse(shift(month.first, -1));
      next.onclick = () => browse(month.next);

      // Replace the grid only. Keyboard focus stays on the button that turned the page.
      table.replaceChildren();
      const headings = table.createTHead().insertRow();
      for (let i = 0; i < 7; i++) {
        const date = shift(month.first, i - offset);
        const th = document.createElement('th');
        th.scope = 'col';
        th.ariaLabel = long.format(date);
        th.textContent = short.format(date);
        if (weekend.has(date.getDay())) th.className = 'weekend';
        headings.append(th);
      }
      // Six weeks keep the controls in place when browsing, including in a bottom corner.
      const body = table.createTBody();
      const number = new Intl.DateTimeFormat(language, { calendar, day: 'numeric' });
      for (let i = 0; i < 6; i++) {
        const row = body.insertRow();
        for (let j = 0; j < 7; j++) {
          const date = shift(month.first, i * 7 + j - offset);
          const cell = row.insertCell();
          const label = document.createElement('span');
          label.textContent = number.format(date);
          cell.append(label);
          if (weekend.has(date.getDay())) cell.className = 'weekend';
          if (date < month.first || date >= month.next) {
            label.ariaHidden = 'true';
            continue;
          }
          cell.title = other.format(date);
          if (date.toDateString() === rendered) {
            cell.ariaCurrent = 'date';
            cursor = null;
          }
        }
      }
      clearTimeout(timer);
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(render, midnight.getTime() - now.getTime());
    };
    const browse = (/** @type {Date | null} */ date) => {
      cursor = date;
      render();
    };
    today.onclick = () => browse(null);
    atria.on('settings', () => browse(null));
    const onVisible = () => {
      if (document.visibilityState === 'visible' && rendered !== new Date().toDateString())
        render();
    };
    document.addEventListener('visibilitychange', onVisible);
    stop = () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    render();
  },
  deactivate() {
    stop();
  },
};
