import { useEffect, useState } from 'react';

export type View = 'overview' | 'investigations' | 'truth' | 'evidence' | 'consistency' | 'timeline' | 'graph' | 'lab' | 'dna' | 'reversal' | 'assistant' | 'reports' | 'settings';
export const VIEWS: View[] = ['overview', 'investigations', 'truth', 'evidence', 'consistency', 'timeline', 'graph', 'lab', 'dna', 'reversal', 'assistant', 'reports', 'settings'];
export interface WRoute { view: View; p1?: string; p2?: string }

/** Hash shape: #/investigate/<view>/<param1>/<param2>. Plain "#/investigate" (Part 1 link) resolves to the overview. */
function read(): WRoute {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').slice(1).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const view = (VIEWS as string[]).includes(parts[0]) ? (parts[0] as View) : 'overview';
  return { view, p1: parts[1] || undefined, p2: parts[2] || undefined };
}
export function useWorkspaceRoute(): WRoute {
  const [r, setR] = useState<WRoute>(read);
  useEffect(() => {
    const on = () => setR(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}
export const go = (view: View, p1?: string, p2?: string) => {
  const seg = [view, p1, p2].filter(Boolean).map((s) => encodeURIComponent(s as string)).join('/');
  window.location.hash = `#/investigate/${seg}`;
};
export const hrefOf = (view: View, p1?: string) => `#/investigate/${[view, p1].filter(Boolean).map((s) => encodeURIComponent(s as string)).join('/')}`;
