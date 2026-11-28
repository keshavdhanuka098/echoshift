import { CheckCircle2, CircleHelp, FlaskConical, XCircle } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { dnaGlyph } from '../../lib/forensics/evidenceDna';
import type { ProbeState, Verdict } from '../../lib/forensics/hypotheses';
import { SCORE_DISCLOSURE } from '../../lib/forensics/hypotheses';
import type { Cite } from '../../lib/forensics/copilot';
import { go } from '../../hooks/useWorkspaceRoute';
import { Badge, Modal, cx } from './kit';
import { useState } from 'react';

/** Marks a number as a simulated heuristic score. Always shown beside scores so it is never mistaken for a probability. */
export function SimBadge({ className }: { className?: string }) {
  return <span title={SCORE_DISCLOSURE.short}><Badge tone="violet" className={className}><FlaskConical size={10} />{SCORE_DISCLOSURE.badge}</Badge></span>;
}
export function ScoreInfo({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Simulated score vs calibrated probability" wide>
      <div className="space-y-4 text-sm text-slate-300">
        <p>{SCORE_DISCLOSURE.long}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-violet-echo/40 bg-violet-echo/5 p-4"><p className="font-mono text-[10px] uppercase tracking-widest text-violet-300">Simulated score (used here)</p><p className="mt-2 text-xs text-slate-300">Hand-set weights. Ranks explanations against each other. Shown with a striped bar and the “Simulated score” label.</p></div>
          <div className="rounded-xl border border-white/10 p-4"><p className="font-mono text-[10px] uppercase tracking-widest text-slate-400">Calibrated probability (not available)</p><p className="mt-2 text-xs text-slate-400">Would require outcomes from many past investigations to check that “60%” cases turn out true about 60% of the time. No such data exists in this workspace.</p></div>
        </div>
      </div>
    </Modal>
  );
}
export function ScoreBar({ value, tone = 'cyan', label }: { value: number; tone?: 'cyan' | 'violet' | 'rose'; label: string }) {
  const color = { cyan: '#E6A23C', violet: '#7C94AF', rose: '#E05252' }[tone];
  return (
    <div role="meter" aria-label={`${label}, simulated score`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
      <div className="h-full rounded-sm transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(2, value * 100)}%`, backgroundColor: color, backgroundImage: 'repeating-linear-gradient(135deg, rgba(255,255,255,.28) 0 3px, transparent 3px 7px)' }} />
    </div>
  );
}
export function VerdictIcon({ v, size = 15 }: { v: Verdict; size?: number }) {
  if (v === 'supports') return <CheckCircle2 size={size} className="shrink-0 text-emerald-400" aria-label="Supports" />;
  if (v === 'contradicts') return <XCircle size={size} className="shrink-0 text-rose-400" aria-label="Contradicts" />;
  return <CircleHelp size={size} className="shrink-0 text-amber-400" aria-label="Missing" />;
}
export const stateWord = (s: ProbeState) => (s === 'observed' ? 'observed' : s === 'not_observed' ? 'not observed' : s === 'unknown' ? 'cannot check' : 'n/a');

export function CiteChip({ c }: { c: Cite }) {
  return (
    <button type="button" onClick={() => go('evidence', c.evidenceId, c.eventId)} title="Open this record in the Evidence Explorer"
      className="rounded-md border border-cyan-echo/30 bg-cyan-echo/5 px-1.5 py-0.5 font-mono text-[10px] text-cyan-echo hover:bg-cyan-echo/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70">{c.label}</button>
  );
}
export const CiteList = ({ cites }: { cites: Cite[] }) => (cites.length ? <span className="mt-1 flex flex-wrap gap-1">{cites.map((c, i) => <CiteChip key={i} c={c} />)}</span> : null);

/** Unique visual fingerprint for a SHA-256 value. */
export function DnaGlyph({ hash, size = 72, label }: { hash: string; size?: number; label?: string }) {
  const g = useMemo(() => dnaGlyph(hash), [hash]);
  const id = `dna-${hash.slice(0, 8)}-${size}`;
  const cell = 6;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label ?? `Evidence DNA for hash ${hash.slice(0, 12)}`} className="shrink-0 rounded">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={`hsl(${30 + (g.hue1 % 12)} 78% 56%)`} /><stop offset="1" stopColor={`hsl(${210 + (g.hue2 % 14)} 30% 56%)`} /></linearGradient></defs>
      <rect width="64" height="64" rx="3" fill="#0B1118" stroke="rgba(255,255,255,.12)" />
      {g.cells.map((row, y) => row.map((on, x) => on && <rect key={`${x}-${y}`} x={14 + x * cell - 0} y={8 + y * cell} width={cell - 1} height={cell - 1} rx="1.2" fill={`url(#${id})`} />))}
      {g.bars.map((b, i) => <rect key={i} x={4 + i * 1.875} y={52 + (14 - b) * 0.3} width="1.2" height={Math.max(1.5, b * 0.55)} fill={`hsl(${212 + (g.hue3 % 12)} 30% 64%)`} opacity=".85" />)}
    </svg>
  );
}

export function InfoNote({ tone = 'info', children, icon }: { tone?: 'info' | 'warn'; children: ReactNode; icon?: ReactNode }) {
  return <p className={cx('flex gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed', tone === 'warn' ? 'border-amber-400/30 bg-amber-400/5 text-amber-100' : 'border-white/10 bg-white/[0.03] text-slate-300')}>{icon}<span>{children}</span></p>;
}
export function useToggle(init = false): [boolean, () => void, (v: boolean) => void] { const [v, s] = useState(init); return [v, () => s((x) => !x), s]; }
