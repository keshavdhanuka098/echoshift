import Lenis from 'lenis';

let lenis: Lenis | null = null;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Inertial wheel scrolling on desktop. Touch devices keep native momentum scrolling, which is already smooth. */
export function startSmoothScroll(): () => void {
  if (reduced()) return () => undefined;
  const l = new Lenis({ duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4), smoothWheel: true, wheelMultiplier: 0.95, touchMultiplier: 1.4 });
  lenis = l;
  let raf = requestAnimationFrame(function loop(t) { l.raf(t); raf = requestAnimationFrame(loop); });
  return () => { cancelAnimationFrame(raf); l.destroy(); if (lenis === l) lenis = null; };
}
export function smoothScrollTo(target: string | number | HTMLElement, offset = -72) {
  if (lenis) lenis.scrollTo(target, { offset: typeof target === 'number' ? 0 : offset, duration: 1.3 });
  else if (typeof target === 'number') window.scrollTo({ top: target, behavior: 'smooth' });
  else (typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
export const jumpTop = () => { if (lenis) lenis.scrollTo(0, { immediate: true, force: true }); else window.scrollTo(0, 0); };
