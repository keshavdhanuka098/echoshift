import { jumpTop, smoothScrollTo } from '../lib/smoothScroll';
import { useEffect, useState } from 'react';
export type Route = 'home' | 'investigate';
const read = (): Route => (window.location.hash.startsWith('#/investigate') ? 'investigate' : 'home');

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const on = () => { setRoute(read()); jumpTop(); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
export const navigate = (r: Route) => { window.location.hash = r === 'home' ? '#/' : '#/investigate'; };
export const scrollToId = (id: string) => {
  const go = () => { const el = document.getElementById(id); if (el) smoothScrollTo(el); };
  if (read() !== 'home') { navigate('home'); setTimeout(go, 120); } else go();
};
