import { pageSize, type Size } from './free-layout.ts';

/** Windows this small always have one column. arrange.css and page.css use the same limits. */
export const ONE_COLUMN = '(max-width: 760px), (max-height: 520px)';

/** How far the fixed places are from the edges of the page, and from each other, see page.css. */
const EDGE = 24;
const GAP = 16;
/** The bottom-right place leaves room for the settings button, see page.css. */
const BUTTON = 76;
/** The least height a corner that scrolls is left with, before the two on one side share. */
const MIN_SCROLL = 160;

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type Corner = (typeof CORNERS)[number];

export interface Places extends Record<Corner, Size> {
  /** The widest of the search bar and the widgets above and below it. */
  middle: number;
}

/**
 * Whether the corners fit beside the middle column, so that none of them covers the search bar or
 * the widgets above and below it. Sizes only, not where things are now, so the answer stays the
 * same whichever layout the page shows.
 */
export function fitsBeside(page: Size, places: Places): boolean {
  const middle = Math.min(places.middle, page.width - 2 * EDGE);
  const side = (page.width - middle) / 2;
  const fits = (top: Size, bottom: Size) => {
    const width = Math.max(top.width, bottom.width);
    return width === 0 || EDGE + width + GAP <= side;
  };
  return (
    fits(places['top-left'], places['bottom-left']) &&
    fits(places['top-right'], places['bottom-right'])
  );
}

/**
 * How tall each corner may be so that the two on one side do not meet. The shorter one keeps its
 * height, and the other one scrolls in what is left; with too little left, they share the side.
 */
export function cornerHeights(page: Size, places: Places): Partial<Record<Corner, number>> {
  const limits: Partial<Record<Corner, number>> = {};
  const share = (top: Corner, bottom: Corner, below: number) => {
    const high = places[top].height;
    const low = places[bottom].height;
    const room = page.height - EDGE - below - (high && low ? GAP : 0);
    if (high + low <= room) return;
    if (!low) limits[top] = room;
    else if (!high) limits[bottom] = room;
    // The shorter one stays whole if that leaves the other enough to scroll in, else they share.
    else if (room - Math.min(high, low) < MIN_SCROLL) limits[top] = limits[bottom] = room / 2;
    else if (high <= low) limits[bottom] = room - high;
    else limits[top] = room - low;
  };
  share('top-left', 'bottom-left', EDGE);
  share('top-right', 'bottom-right', BUTTON);
  return limits;
}

/** What a place holds: its widest widget, and all of them one above the other. */
export function placeSize(items: Size[]): Size {
  if (items.length === 0) return { width: 0, height: 0 };
  return {
    width: Math.max(...items.map(({ width }) => width)),
    height: items.reduce((sum, { height }) => sum + height, 0) + GAP * (items.length - 1),
  };
}

/**
 * Keeps the widgets in the fixed places from covering each other or the search bar. When the
 * corners do not fit beside the search bar, the page has one column, as on a small window. When two
 * corners on one side do not fit above each other, one of them scrolls. While arranging, the page
 * keeps the places the widgets are being moved between.
 */
export class PageLayout {
  readonly #page: HTMLElement;
  readonly #oneColumn = matchMedia(ONE_COLUMN);
  readonly #observer = new MutationObserver(() => this.#schedule());
  readonly #schedule = () => {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.update();
    });
  };
  #frame = 0;
  #arranging = false;

  constructor(page: HTMLElement) {
    this.#page = page;
    // Widgets come and go, show themselves, and change height when their plugin says so.
    this.#observer.observe(page, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
    addEventListener('resize', this.#schedule);
    this.#oneColumn.addEventListener('change', this.#schedule);
    this.update();
  }

  set arranging(arranging: boolean) {
    this.#arranging = arranging;
    this.update();
  }

  update(): void {
    const page = pageSize();
    const places = this.#measure();
    const column = this.#oneColumn.matches || (!this.#arranging && !fitsBeside(page, places));
    this.#page.toggleAttribute('data-column', column);
    const limits = column ? {} : cornerHeights(page, places);
    for (const corner of CORNERS) {
      const slot = this.#slot(corner);
      const limit = limits[corner];
      const value = limit === undefined ? '' : `${Math.floor(limit)}px`;
      // Writing the same value again would only wake the observer.
      if (slot.style.getPropertyValue('--room') !== value) slot.style.setProperty('--room', value);
      slot.toggleAttribute('data-scroll', limit !== undefined);
    }
  }

  stop(): void {
    this.#observer.disconnect();
    removeEventListener('resize', this.#schedule);
    this.#oneColumn.removeEventListener('change', this.#schedule);
    cancelAnimationFrame(this.#frame);
  }

  #slot(place: string): HTMLElement {
    return this.#page.querySelector<HTMLElement>(`[data-slot="${place}"]`)!;
  }

  #measure(): Places {
    const items = (place: string) =>
      [
        ...this.#slot(place).querySelectorAll<HTMLElement>(
          ':scope > :is(.widget.is-visible, .plugin-failed)',
        ),
      ].map((item) => ({
        // The width the widget asks for, not what one column leaves it.
        width: parseFloat(item.style.width) || item.offsetWidth,
        // The height its plugin asked for, which a corner that scrolls does not change.
        height:
          parseFloat(item.querySelector<HTMLElement>('.plugin-frame')?.style.height ?? '') ||
          item.offsetHeight,
      }));
    const corners = Object.fromEntries(
      CORNERS.map((corner) => [corner, placeSize(items(corner))]),
    ) as Record<Corner, Size>;
    const search = this.#page.querySelector<HTMLElement>('.search')?.offsetWidth ?? 0;
    const middle = Math.max(
      search,
      ...items('above-search').map(({ width }) => width),
      ...items('below-search').map(({ width }) => width),
    );
    return { ...corners, middle };
  }
}
