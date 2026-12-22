/** How much longer appearing takes than a change of state: `--duration-appear` over `--duration`. */
export const APPEAR = 1.5;

/** Whether things may move. The page turns off CSS motion by itself, but not `element.animate`. */
export const moves = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The duration of a change of state and the curve, from the tokens. */
export function timing() {
  const style = getComputedStyle(document.documentElement);
  const value = style.getPropertyValue('--duration').trim();
  const duration = value.endsWith('ms') ? parseFloat(value) : parseFloat(value) * 1000;
  const easing = style.getPropertyValue('--ease').trim() || 'ease-out';
  return { duration: Number.isFinite(duration) ? duration : 160, easing };
}
