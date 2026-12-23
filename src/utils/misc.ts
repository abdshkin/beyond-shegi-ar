/** Небольшие математические и общие помощники. */

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Плавная ступенька 0…1 (Эрмит). */
export const smoothstep = (value: number): number => {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Линейная интерполяция. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Детерминированный генератор псевдослучайных чисел (для стабильной сцены). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Телефон/планшет с сенсорным вводом — для выбора бюджета частиц и pixelRatio. */
export function isMobileDevice(): boolean {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const ua = navigator.userAgent || '';
  return coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/** Уважает системную настройку «уменьшить движение». */
export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
