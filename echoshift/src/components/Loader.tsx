import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'framer-motion';
import { useState } from 'react';
import { STAGES } from '../hooks/useBootstrap';
import { LogoAssembly } from './Logo';

const WORD = 'ECHOSHIFT'.split('');

function Letter({ ch, k, progress }: { ch: string; k: number; progress: MotionValue<number> }) {
  const a = 0.62 + k * 0.03;
  const opacity = useTransform(progress, [a, a + 0.07], [0, 1], { clamp: true });
  return <motion.span style={{ opacity }} className={k >= 4 ? 'inline-block text-cyan-echo' : 'inline-block text-slate-100'}>{ch}</motion.span>;
}

const Corner = ({ cls }: { cls: string }) => <span aria-hidden className={`absolute h-6 w-6 border-steel/60 ${cls}`} />;

/** Boot loader: the logo is drawn stroke by stroke as real startup tasks complete. Progress is driven by useBootstrap. */
export function Loader({ progress, stage }: { progress: MotionValue<number>; stage: number }) {
  const [pct, setPct] = useState(0);
  useMotionValueEvent(progress, 'change', (v) => setPct(Math.min(100, Math.round(v * 100))));
  const idx = Math.min(stage, STAGES.length - 1);
  const label = STAGES[idx];
  const bar = useTransform(progress, (v) => `${Math.min(100, v * 100)}%`);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#06090E]"
      exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: 'easeOut' }}
      role="progressbar" aria-label="Loading ECHOSHIFT" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct}% · ${label}`}
    >
      <div aria-hidden className="grid-bg absolute inset-0 opacity-70" />
      <div aria-hidden className="absolute inset-6 sm:inset-10">
        <Corner cls="left-0 top-0 border-l border-t" /><Corner cls="right-0 top-0 border-r border-t" /><Corner cls="bottom-0 left-0 border-b border-l" /><Corner cls="bottom-0 right-0 border-b border-r" />
        <p className="absolute left-0 top-0 ml-9 font-mono text-[10px] uppercase tracking-[0.25em] text-slate-500">Digital forensic intelligence</p>
        <p className="absolute bottom-0 right-0 mr-9 font-mono text-[10px] uppercase tracking-[0.25em] text-slate-500">Local session</p>
      </div>

      <div className="relative z-10 flex w-full max-w-md flex-col items-center px-6">
        <LogoAssembly progress={progress} size={132} />
        <div className="mt-7 text-2xl font-semibold tracking-[0.3em] sm:text-3xl" aria-hidden>
          {WORD.map((c, k) => <Letter key={k} ch={c} k={k} progress={progress} />)}
        </div>

        <div className="mt-10 w-full max-w-sm" aria-hidden>
          <div className="flex items-baseline justify-between font-mono text-[11px] text-slate-500">
            <span>STAGE {idx + 1}/{STAGES.length}</span><span className="tabular-nums text-slate-200">{String(pct).padStart(3, '0')}%</span>
          </div>
          <div className="relative mt-2 h-px w-full bg-white/10"><motion.div className="absolute inset-y-0 left-0 h-[2px] -translate-y-px bg-cyan-echo" style={{ width: bar }} /></div>
          <p className="mt-3 h-4 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">{label.replace('...', '')}</p>
        </div>
      </div>
    </motion.div>
  );
}
