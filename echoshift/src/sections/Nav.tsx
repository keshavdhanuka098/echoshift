import { smoothScrollTo } from '../lib/smoothScroll';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { navigate, scrollToId } from '../hooks/useRoute';

export const LINKS = [
  ['problem', 'Problem'], ['engine', 'Engine'], ['graph', 'Evidence Graph'],
  ['reconstruction', 'Reconstruction'], ['assistant', 'Assistant'], ['integrity', 'Integrity'], ['architecture', 'Architecture'],
] as const;

export function Nav() {
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const go = (id: string) => { setOpen(false); scrollToId(id); };
  return (
    <header className={`fixed inset-x-0 top-0 z-40 border-b transition-colors ${solid || open ? 'border-white/[0.09] bg-ink/95' : 'border-transparent'}`}>
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5">
        <button type="button" onClick={() => smoothScrollTo(0)} aria-label="ECHOSHIFT home"><Logo /></button>
        <ul className="hidden items-center gap-6 text-[13px] text-slate-400 lg:flex">
          {LINKS.map(([id, l]) => (
            <li key={id}><button type="button" onClick={() => go(id)} className="transition-colors hover:text-white focus-visible:text-white">{l}</button></li>
          ))}
        </ul>
        <div className="flex items-center gap-3">
          <Button onClick={() => navigate('investigate')} className="hidden !py-2 sm:inline-flex">Launch Investigation</Button>
          <button type="button" className="p-2 text-white lg:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden px-5 pb-4 text-slate-300 lg:hidden" aria-label="Sections">
            {LINKS.map(([id, l]) => (
              <li key={id}><button type="button" onClick={() => go(id)} className="w-full border-b border-white/[0.06] py-3 text-left font-mono text-xs uppercase tracking-wider">{l}</button></li>
            ))}
            <li className="pt-2"><Button onClick={() => navigate('investigate')} className="w-full">Launch Investigation</Button></li>
          </motion.ul>
        )}
      </AnimatePresence>
    </header>
  );
}
