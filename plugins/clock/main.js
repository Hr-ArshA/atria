// @ts-check
/** @import { AtriaPlugin, SettingValues } from '../../src/plugin-api/types.ts' */

const STYLE = `
  #root { --time: 88px; --date: 19px; text-align: center; }
  #root[data-size=small] { --time: 56px; --date: 16px; }
  #root[data-size=large] { --time: 112px; --date: 22px; }
  time { display: block; }
  .time { font-size: var(--time); font-weight: 300; line-height: 1; font-variant-numeric: tabular-nums; }
  .date { margin-top: 6px; font-size: var(--date); }
  .places { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 20px; margin: 10px 0 0; padding: 0; list-style: none; color: var(--atria-ink-soft); font-size: calc(var(--date) - 3px); }
  .places:empty { display: none; }
  .places time { display: inline; font-variant-numeric: tabular-nums; }
  .place-time { margin-inline-start: 6px; }
`;

/**
 * The places that can be chosen, named as plugin.json names them; a test keeps both the same. The
 * plugin cannot read its manifest, and no Intl API names a time zone's city.
 */
export const PLACES = /** @type {Record<string, { en: string, fa: string }>} */ ({
  'Pacific/Honolulu': { en: 'Honolulu', fa: 'هونولولو' },
  'America/Anchorage': { en: 'Anchorage', fa: 'انکوریج' },
  'America/Los_Angeles': { en: 'Los Angeles', fa: 'لس‌آنجلس' },
  'America/Vancouver': { en: 'Vancouver', fa: 'ونکوور' },
  'America/Denver': { en: 'Denver', fa: 'دنور' },
  'America/Mexico_City': { en: 'Mexico City', fa: 'مکزیکوسیتی' },
  'America/Chicago': { en: 'Chicago', fa: 'شیکاگو' },
  'America/New_York': { en: 'New York', fa: 'نیویورک' },
  'America/Toronto': { en: 'Toronto', fa: 'تورنتو' },
  'America/Sao_Paulo': { en: 'São Paulo', fa: 'سائوپائولو' },
  'Europe/London': { en: 'London', fa: 'لندن' },
  'Europe/Paris': { en: 'Paris', fa: 'پاریس' },
  'Europe/Amsterdam': { en: 'Amsterdam', fa: 'آمستردام' },
  'Europe/Berlin': { en: 'Berlin', fa: 'برلین' },
  'Europe/Stockholm': { en: 'Stockholm', fa: 'استکهلم' },
  'Europe/Rome': { en: 'Rome', fa: 'رم' },
  'Europe/Athens': { en: 'Athens', fa: 'آتن' },
  'Europe/Istanbul': { en: 'Istanbul', fa: 'استانبول' },
  'Europe/Moscow': { en: 'Moscow', fa: 'مسکو' },
  'Africa/Cairo': { en: 'Cairo', fa: 'قاهره' },
  'Africa/Lagos': { en: 'Lagos', fa: 'لاگوس' },
  'Africa/Johannesburg': { en: 'Johannesburg', fa: 'ژوهانسبورگ' },
  'Asia/Baghdad': { en: 'Baghdad', fa: 'بغداد' },
  'Asia/Riyadh': { en: 'Riyadh', fa: 'ریاض' },
  'Asia/Tehran': { en: 'Tehran', fa: 'تهران' },
  'Asia/Dubai': { en: 'Dubai', fa: 'دبی' },
  'Asia/Kabul': { en: 'Kabul', fa: 'کابل' },
  'Asia/Karachi': { en: 'Karachi', fa: 'کراچی' },
  'Asia/Kolkata': { en: 'Delhi', fa: 'دهلی' },
  'Asia/Dhaka': { en: 'Dhaka', fa: 'داکا' },
  'Asia/Bangkok': { en: 'Bangkok', fa: 'بانکوک' },
  'Asia/Singapore': { en: 'Singapore', fa: 'سنگاپور' },
  'Asia/Shanghai': { en: 'Beijing', fa: 'پکن' },
  'Asia/Hong_Kong': { en: 'Hong Kong', fa: 'هنگ‌کنگ' },
  'Asia/Seoul': { en: 'Seoul', fa: 'سئول' },
  'Asia/Tokyo': { en: 'Tokyo', fa: 'توکیو' },
  'Australia/Perth': { en: 'Perth', fa: 'پرت' },
  'Australia/Sydney': { en: 'Sydney', fa: 'سیدنی' },
  'Pacific/Auckland': { en: 'Auckland', fa: 'اوکلند' },
  UTC: { en: 'UTC', fa: 'UTC' },
});

/** The name of a place in this language, or in English. */
export const placeName = (/** @type {string} */ zone, /** @type {string} */ language) => {
  const names = PLACES[zone];
  return names ? (language === 'fa' ? names.fa : names.en) : zone;
};

/** Year, month and day of this moment in a time zone, or here without one. */
function dayIn(/** @type {Date} */ now, /** @type {string | undefined} */ timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const part = (/** @type {string} */ type) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'));
}

/** How many days the date there is ahead of the date here: -1, 0 or 1. */
export const dayOffset = (
  /** @type {Date} */ now,
  /** @type {string} */ zone,
  /** @type {string | undefined} */ here = undefined,
) => Math.round((dayIn(now, zone) - dayIn(now, here)) / 86_400_000);

/**
 * The chosen places: known ones, each once, in the order of the settings.
 * @param {SettingValues} settings
 * @returns {string[]}
 */
export function chosenPlaces(settings) {
  const zones = [settings.place1, settings.place2, settings.place3].filter(
    /** @returns {zone is string} */
    (zone) => typeof zone === 'string' && Object.hasOwn(PLACES, zone),
  );
  return [...new Set(zones)];
}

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
    // Each place is a name, its time and, when it is another day there, which day.
    const places = document.createElement('ul');
    places.className = 'places';
    root.append(time, date, places);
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
      /** @type {Intl.DateTimeFormatOptions} */
      const clock = {
        hour: 'numeric',
        minute: '2-digit',
        ...(settings.showSeconds && { second: '2-digit' }),
        ...(settings.hours !== 'auto' && {
          hourCycle: /** @type {'h12' | 'h23'} */ (settings.hours),
        }),
      };
      show(time, now.toLocaleTimeString(atria.language, clock));
      renderPlaces(now, clock, chosenPlaces(settings));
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

    const days = new Intl.RelativeTimeFormat(atria.language, { numeric: 'auto' });
    /**
     * @param {Date} now
     * @param {Intl.DateTimeFormatOptions} clock
     * @param {string[]} zones
     */
    const renderPlaces = (now, clock, zones) => {
      // The list is built again only when the places change; the times are updated in place.
      if (places.dataset.zones !== zones.join()) {
        places.dataset.zones = zones.join();
        places.replaceChildren(
          ...zones.map((zone) => {
            const item = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = placeName(zone, atria.language);
            const at = document.createElement('time');
            at.className = 'place-time';
            const day = document.createElement('span');
            day.className = 'place-day';
            item.append(name, at, day);
            return item;
          }),
        );
      }
      zones.forEach((zone, index) => {
        const at = places.children[index]?.querySelector('.place-time');
        const day = places.children[index]?.querySelector('.place-day');
        if (!(at instanceof HTMLElement) || !(day instanceof HTMLElement)) return;
        show(at, now.toLocaleTimeString(atria.language, { ...clock, timeZone: zone }));
        const offset = dayOffset(now, zone);
        show(day, offset ? ` (${days.format(offset, 'day')})` : '');
      });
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
