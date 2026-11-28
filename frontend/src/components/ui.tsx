import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

/** Section reveal: a short, once-only fade/translate. Disabled automatically under prefers-reduced-motion (MotionConfig). */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

export function Button({ children, onClick, variant = 'primary', className = '' }:
  { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost'; className?: string }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded px-5 py-2.5 text-sm font-semibold tracking-wide transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink';
  const v = variant === 'primary'
    ? 'bg-cyan-echo text-ink hover:bg-amber-300'
    : 'border border-steel/60 text-slate-200 hover:border-cyan-echo/60 hover:text-white';
  return <button type="button" onClick={onClick} className={`${base} ${v} ${className}`}>{children}</button>;
}

/** Left-aligned, numbered section header in the style of a case file section. */
export function SectionHeader({ eyebrow, title, children, index }: { eyebrow: string; title: ReactNode; children?: ReactNode; index?: string }) {
  return (
    <Reveal className="mb-10 max-w-3xl">
      <p className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-cyan-echo">
        {index && <span className="text-slate-500">{index}</span>}<span aria-hidden className="h-px w-8 bg-steel/70" />{eyebrow}
      </p>
      <h2 className="mt-4 text-2xl font-semibold leading-tight tracking-tight text-slate-100 md:text-[32px]">{title}</h2>
      {children && <p className="mt-4 max-w-2xl leading-relaxed text-slate-400">{children}</p>}
    </Reveal>
  );
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`glass rounded p-5 ${className}`}>{children}</div>
);
