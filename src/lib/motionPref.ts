import { useSyncExternalStore } from 'react';

/**
 * Motion preference. Deliberately NOT tied to the OS "prefers-reduced-motion" flag: Windows reports it whenever
 * "Show animations" is off (often by accident or via battery saver), which silently disabled the whole story.
 * Motion is on by default; people who want less can turn it off with the "Reduce motion" toggle (persisted).
 */
const KEY = 'echoshift.reduceMotion';
const listeners = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
let current = read();
const apply = () => { if (typeof document !== 'undefined') document.documentElement.dataset.reduceMotion = current ? '1' : '0'; };
apply();

export const reducedMotion = () => current;
export function setReducedMotion(v: boolean) {
  current = v;
  try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* storage unavailable */ }
  apply();
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useReduceMotion = () => useSyncExternalStore(subscribe, () => current, () => false);
