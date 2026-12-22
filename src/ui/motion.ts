import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { APPEAR, moves, timing } from '../core/motion.ts';

type Places = Map<string, { left: number; top: number } | null>;

/** Where each item of the list is, by the key in its `data-key`, unmoved by scrolling. */
function placesIn(list: HTMLElement): Places {
  const items = list.querySelectorAll<HTMLElement>(':scope > [data-key]');
  return new Map([...items].map((item) => [item.dataset.key!, placeOf(item)]));
}
const placeOf = (item: HTMLElement) => ({ left: item.offsetLeft, top: item.offsetTop });

/**
 * Moves a list whose items come and go, as docs/design.md describes: a new item fades in from 6
 * pixels above, and the others slide from where they were to where they are now. Only items that
 * come or go move anything, not the first time the list shows, nor a new order, which the user
 * dragged into place already. `seen` are the keys the user saw before the list showed, when it
 * shows again after another screen: the others fade in then.
 */
export function useListMotion(
  list: RefObject<HTMLElement | null>,
  keys: readonly string[],
  seen?: readonly string[],
): void {
  const places = useRef<Places | null>(null);
  const members = [...keys].sort().join('\n');

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) {
      places.current = null;
      return;
    }
    const before = places.current ?? (seen && new Map(seen.map((key) => [key, null])));
    const now = placesIn(element);
    places.current = now;
    if (!before || !moves()) return;
    const { duration, easing } = timing();
    for (const item of element.querySelectorAll<HTMLElement>(':scope > [data-key]')) {
      const was = before.get(item.dataset.key!);
      const is = now.get(item.dataset.key!)!;
      if (was === undefined) {
        item.animate([{ opacity: 0, transform: 'translateY(-6px)' }, {}], {
          duration: duration * APPEAR,
          easing,
        });
      } else if (was && (was.left !== is.left || was.top !== is.top)) {
        const from = `translate(${was.left - is.left}px, ${was.top - is.top}px)`;
        item.animate([{ transform: from }, {}], { duration, easing });
      }
    }
  }, [members]);

  // A new order moves nothing, but the next change starts from it.
  useLayoutEffect(() => {
    if (places.current && list.current) places.current = placesIn(list.current);
  });

  // Items also change size without coming or going, as when their options open.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (places.current) places.current = placesIn(element);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [members]);
}
