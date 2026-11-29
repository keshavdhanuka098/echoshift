import type { ReactNode } from 'react';
import type { Severity } from '../../lib/forensics/types';
import { SevBadge, cx } from './kit';

const RADII = [14, 26, 38, 50, 62, 74];
const CX = 100;
const CY = 100;

function toneFor(score: number | null) {
  if (score === null) return '#64748B';
  return score >= 70 ? '#42B883' : score >= 45 ? '#E6A23C' : '#E05252';
}

export function ShiftGauge({ score, size = 240 }: { score: number | null; size?: number }) {
  const drift = score === null ? 0 : Math.max(0, Math.min(100, 100 - score));
  const dx = (drift / 100) * 26;
  const dy = -(drift / 100) * 12;
  const tone = toneFor(score);
  const label = score === null ? 'Echo shift gauge: no cross-source comparison yet' : `Echo shift gauge: ${drift} points of shift, ${score} percent consistent`;
  const slide = { transform: `translate(${dx}px, ${dy}px)`, transition: 'transform 1.1s cubic-bezier(.2,.8,.2,1)' };
  return (
    <svg viewBox="0 0 200 140" width={size} height={(size * 140) / 200} role="img" aria-label={label} className="shrink-0">
      <g fill="none" strokeWidth="3" strokeLinecap="round">
        {RADII.map((r) => <path key={r} d={`M${CX - r} ${CY}A${r} ${r} 0 0 1 ${CX} ${CY - r}`} stroke="#E6A23C" opacity={0.95} />)}
        <g style={slide}>
          {RADII.map((r) => <path key={r} d={`M${CX} ${CY - r}A${r} ${r} 0 0 1 ${CX + r} ${CY}`} stroke="#7C94AF" />)}
        </g>
      </g>
      {drift > 0 && (
        <g stroke={tone} strokeWidth="1" strokeDasharray="2 2.5" style={{ transition: 'opacity .6s' }}>
          {RADII.map((r) => <line key={r} x1={CX} y1={CY - r} x2={CX + dx} y2={CY - r + dy} />)}
        </g>
      )}
      <g>
        {RADII.map((r) => <circle key={r} cx={CX - r} cy={CY} r="2" fill="#E6A23C" />)}
        <g style={slide}>{RADII.map((r) => <circle key={r} cx={CX + r} cy={CY} r="2" fill="#7C94AF" />)}</g>
      </g>
      <g stroke="#526B85" strokeWidth="1">
        <line x1={CX - 80} y1="114" x2={CX + 80} y2="114" />
        {Array.from({ length: 17 }, (_, i) => <line key={i} x1={CX - 80 + i * 10} y1="114" x2={CX - 80 + i * 10} y2={i % 4 === 0 ? 122 : 118} />)}
      </g>
      <g style={{ transform: `translateX(${dx * 0.9}px)`, transition: 'transform 1.1s cubic-bezier(.2,.8,.2,1)' }}>
        <path d={`M${CX} 117 l-4 8 h8 z`} fill={tone} />
      </g>
      <line x1={CX} y1="104" x2={CX} y2="112" stroke="#E6A23C" strokeWidth="2.4" strokeDasharray="2 2.5" />
      <text x={CX - 80} y="136" fill="#667587" fontSize="7" fontFamily="JetBrains Mono, monospace" letterSpacing="1.2">ALIGNED</text>
      <text x={CX + 80} y="136" fill="#667587" fontSize="7" fontFamily="JetBrains Mono, monospace" letterSpacing="1.2" textAnchor="end">SHIFTED</text>
    </svg>
  );
}

interface Recent { id: string; severity: Severity; title: string; invId: string }

function Readout({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="border-l border-white/[0.09] pl-4">
      <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{label}</dt>
      <dd className={cx('mt-1 font-mono text-2xl font-semibold text-slate-100', tone)}>{value}</dd>
    </div>
  );
}

export function VerdictBanner({ score, level, contradictions, sources, caseId, caseTitle, integrity, recent }: {
  score: number | null; level: string | null; contradictions: number; sources: number; caseId?: string; caseTitle?: string; integrity: number; recent: Recent[];
}) {
  const drift = score === null ? null : Math.max(0, 100 - score);
  const headline = score === null ? 'Nothing to compare yet' : level === 'consistent' ? 'Your sources tell one story' : level === 'suspicious' ? 'Your sources tell different stories' : 'Your sources mostly agree, with gaps';
  const tone = score === null ? 'text-slate-400' : score >= 70 ? 'text-emerald-400' : score >= 45 ? 'text-amber-400' : 'text-rose-400';
  return (
    <section aria-label="Echo shift summary for the active case" className="glass brackets relative mb-6 overflow-hidden rounded">
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60 grid-bg" />
      <div className="relative grid items-center gap-6 p-5 md:grid-cols-[auto_1fr] lg:grid-cols-[auto_1fr_300px] lg:p-6">
        <div className="mx-auto"><ShiftGauge score={score} size={250} /></div>
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-cyan-echo">Echo shift index{caseId ? ` · ${caseId}` : ''}</p>
          <h2 className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-white md:text-3xl">{headline}</h2>
          {caseTitle && <p className="mt-1 truncate text-sm text-slate-400">{caseTitle}</p>}
          <p className="mt-4 flex items-baseline gap-3">
            <span className={cx('font-mono text-5xl font-semibold leading-none', tone)}>{drift === null ? '--' : drift}</span>
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">points of shift</span>
          </p>
          <p className="mt-3 max-w-xl text-xs leading-relaxed text-slate-500">Amber arcs are one record of events, steel arcs are what the other sources say. The further the steel half drifts, the less they agree. Simulated heuristic score, not a probability.</p>
        </div>
        <dl className="grid grid-cols-3 gap-4 lg:grid-cols-1 lg:gap-5">
          <Readout label="Sources compared" value={sources} />
          <Readout label="Contradictions" value={contradictions} tone={contradictions ? 'text-amber-400' : undefined} />
          <Readout label="Hashes verified" value={`${integrity}%`} tone={integrity === 100 ? 'text-emerald-400' : undefined} />
        </dl>
      </div>
      {recent.length > 0 && (
        <div aria-hidden className="relative flex overflow-hidden border-t border-white/[0.09] bg-black/25 py-2">
          <span className="z-10 shrink-0 bg-[#0B1118] px-4 font-mono text-[10px] uppercase tracking-[0.22em] text-cyan-echo">Flagged</span>
          <div className="marquee flex shrink-0 gap-10 whitespace-nowrap pr-10">
            {[...recent, ...recent].map((e, i) => (
              <span key={`${e.id}-${i}`} className="flex items-center gap-2 text-xs text-slate-400"><SevBadge s={e.severity} /><span className="text-slate-200">{e.title}</span><span className="font-mono text-[11px] text-slate-600">{e.invId}</span></span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
