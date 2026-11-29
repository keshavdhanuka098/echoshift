import { useId, useState } from 'react';

export const PALETTE = ['#E6A23C', '#7C94AF', '#E05252', '#42B883', '#526B85', '#A9BACB'];

/** Area/line chart with hover read-out. Values plotted left → right; labels optional. */
export function AreaChart({ data, labels, height = 160, color = '#E6A23C', unit = '', ariaLabel }: { data: number[]; labels?: string[]; height?: number; color?: string; unit?: string; ariaLabel: string }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = height, pad = { l: 28, r: 8, t: 10, b: 18 };
  const max = Math.max(4, ...data), n = data.length;
  const x = (i: number) => pad.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const area = n ? `${line} L${x(n - 1)} ${H - pad.b} L${x(0)} ${H - pad.b} Z` : '';
  const ticks = [0, Math.round(max / 2), max];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={ariaLabel}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) / r.width) * W - pad.l) / ((W - pad.l - pad.r) / Math.max(1, n - 1)))))); }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        {ticks.map((t) => (
          <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.07)" /><text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#64748b">{t}</text></g>
        ))}
        {n > 0 && <><path d={area} fill={`url(#${id})`} /><path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" /></>}
        {labels && [0, Math.floor(n / 2), n - 1].filter((i, k, a) => n > 0 && a.indexOf(i) === k).map((i) => (
          <text key={i} x={x(i)} y={H - 4} fontSize="9" fill="#64748b" textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{labels[i]}</text>
        ))}
        {hover !== null && n > 0 && <g><line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="rgba(255,255,255,.25)" /><circle cx={x(hover)} cy={y(data[hover])} r="3.5" fill={color} stroke="#080C12" strokeWidth="1.5" /></g>}
      </svg>
      {hover !== null && n > 0 && (
        <div className="pointer-events-none absolute right-2 top-1 rounded-md border border-white/10 bg-[#101720] px-2 py-1 font-mono text-[11px] text-slate-200">
          {labels?.[hover] ? `${labels[hover]} · ` : ''}{data[hover]}{unit}
        </div>
      )}
    </div>
  );
}

export interface Seg { label: string; value: number; color: string }
export function Donut({ data, center, sub, size = 168 }: { data: Seg[]; center: string; sub: string; size?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const R = 52, C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 140 140" className="-rotate-90" role="img" aria-label={`${sub}: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
          <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="16" />
          {total > 0 && data.map((d) => {
            const len = (d.value / total) * C;
            const el = <circle key={d.label} cx="70" cy="70" r={R} fill="none" stroke={d.color} strokeWidth="16" strokeDasharray={`${Math.max(0, len - 2)} ${C - Math.max(0, len - 2)}`} strokeDashoffset={-off} />;
            off += len; return el;
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center"><div><div className="text-2xl font-semibold text-white">{center}</div><div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">{sub}</div></div></div>
      </div>
      <ul className="min-w-[150px] flex-1 space-y-2 text-sm">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: d.color }} /><span className="flex-1 text-slate-300">{d.label}</span><span className="font-mono text-xs text-slate-400">{d.value}</span></li>
        ))}
      </ul>
    </div>
  );
}

export function Ring({ value, label, size = 150, color = '#E6A23C' }: { value: number | null; label: string; size?: number; color?: string }) {
  const R = 52, C = 2 * Math.PI * R;
  const v = value ?? 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="-rotate-90" role="img" aria-label={`${label}: ${value === null ? 'not available' : value + ' percent'}`}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="7" />
        {value !== null && <circle cx="60" cy="60" r={R} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - v / 100)} style={{ transition: 'stroke-dashoffset .8s ease' }} />}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center"><div><div className="text-3xl font-semibold text-white">{value === null ? 'n/a' : `${value}%`}</div><div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">{label}</div></div></div>
    </div>
  );
}

/** Square matrix, value in [-1, 1] (agree → cyan, conflict → rose, none → blank). Each cell carries a text value, so colour is not the only signal. */
export function Heatmap({ rows, cols, cells, ariaLabel }: { rows: string[]; cols: string[]; cells: (number | null)[][]; ariaLabel: string }) {
  const color = (v: number | null) => v === null ? 'transparent' : v >= 0 ? `rgba(0,217,255,${0.12 + 0.5 * v})` : `rgba(244,63,94,${0.15 + 0.5 * -v})`;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-center" aria-label={ariaLabel}>
        <thead><tr><th />{cols.map((c) => <th key={c} scope="col" className="px-1 pb-1 text-[10px] font-medium text-slate-400"><span className="block max-w-[90px] truncate" title={c}>{c}</span></th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r}>
              <th scope="row" className="pr-2 text-right text-[10px] font-medium text-slate-400"><span className="block max-w-[110px] truncate" title={r}>{r}</span></th>
              {cols.map((c, j) => {
                const v = cells[i][j];
                return <td key={c} title={v === null ? 'No comparable claims' : `${r} ↔ ${c}: ${v.toFixed(2)}`} className="h-9 min-w-[44px] rounded-md border border-white/5 font-mono text-[11px] text-white" style={{ background: i === j ? 'rgba(255,255,255,.04)' : color(v) }}>{i === j ? '·' : v === null ? '–' : v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center gap-4 text-[10px] text-slate-500"><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-cyan-echo/60" />agree (+1)</span><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-rose-500/60" />conflict (−1)</span><span>– no overlap</span></div>
    </div>
  );
}

export function Sparkline({ data, color = '#E6A23C', w = 90, h = 28 }: { data: number[]; color?: string; w?: number; h?: number }) {
  if (data.length < 2) return null;
  const max = Math.max(...data, 1), min = Math.min(...data, 0);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - 2 - ((v - min) / (max - min || 1)) * (h - 4)}`).join(' ');
  return <svg width={w} height={h} aria-hidden><polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
