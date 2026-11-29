import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'framer-motion';
import { useState, type ReactNode } from 'react';

/* Original illustrations, drawn in SVG. Every animated value is derived from `t`: the chapter's own 0..1 scroll progress. */
type T = MotionValue<number>;
const AMBER = '#E6A23C', STEEL = '#7C94AF', ROSE = '#E05252', GREEN = '#42B883', SLATE = '#B4BECA', PANEL = '#101720', LINE = 'rgba(255,255,255,0.14)';
const ramp = (t: T, a: number, b: number) => useTransform(t, [a, b], [0, 1], { clamp: true });
const mono = { fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as const;

export function Frame({ t, kicker, title, body, children, reverse }: { t: T; kicker: string; title: ReactNode; body: ReactNode; children?: ReactNode; reverse?: boolean }) {
  const o = ramp(t, 0, 0.14), y = useTransform(t, [0, 0.14], [24, 0], { clamp: true });
  return (
    <div className={`mx-auto grid h-full w-full max-w-6xl items-center gap-6 px-6 pt-16 md:grid-cols-2 md:gap-12 ${reverse ? 'md:[&>*:first-child]:order-2' : ''}`}>
      <motion.div style={{ opacity: o, y }}>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-echo">{kicker}</p>
        <h2 className="mt-3 text-3xl font-semibold leading-[1.1] tracking-tight text-white md:text-5xl">{title}</h2>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400 md:text-base">{body}</p>
      </motion.div>
      <div className="relative">{children}</div>
    </div>
  );
}
const Svg = ({ children, label }: { children: ReactNode; label: string }) => (
  <svg viewBox="0 0 560 380" role="img" aria-label={label} className="h-auto w-full max-h-[46vh] md:max-h-[62vh]">{children}</svg>
);

/* 1. four systems, four versions of the truth ------------------------------------------------------------------------- */
const CARDS = [
  { name: 'AUTHENTICATION', host: 'auth-01', ts: '02:14:06.940', msg: 'LOGIN REJECTED', c: ROSE, x: 10, y: 20, dx: -70, dy: -30 },
  { name: 'APPLICATION', host: 'app-srv-02', ts: '02:14:07.212', msg: 'LOGIN SUCCESSFUL', c: GREEN, x: 290, y: 20, dx: 70, dy: -30 },
  { name: 'NETWORK', host: 'nm-edge-1', ts: '02:12:00', msg: 'NO SESSION OBSERVED', c: STEEL, x: 10, y: 210, dx: -70, dy: 30 },
  { name: 'DATABASE', host: 'db-fin-01', ts: '02:15:30', msg: 'SENSITIVE RECORD ACCESSED', c: AMBER, x: 290, y: 210, dx: 70, dy: 30 },
];
function Card({ t, i }: { t: T; i: number }) {
  const c = CARDS[i], k = ramp(t, 0.05 + i * 0.07, 0.35 + i * 0.07);
  const x = useTransform(k, [0, 1], [c.dx, 0]), y = useTransform(k, [0, 1], [c.dy, 0]);
  return (
    <motion.g style={{ x, y, opacity: k }}>
      <rect x={c.x} y={c.y} width={260} height={150} rx={4} fill={PANEL} stroke={LINE} />
      <rect x={c.x} y={c.y} width={3} height={150} fill={c.c} />
      <text x={c.x + 18} y={c.y + 28} fill={SLATE} fontSize="11" letterSpacing="2" style={mono}>{c.name}</text>
      <text x={c.x + 18} y={c.y + 46} fill="#64748B" fontSize="10" style={mono}>{c.host}</text>
      {[0, 1, 2].map((r) => <rect key={r} x={c.x + 18} y={c.y + 62 + r * 11} width={[170, 120, 150][r]} height={3} rx={1.5} fill="rgba(255,255,255,0.08)" />)}
      <text x={c.x + 18} y={c.y + 112} fill="#94A3B8" fontSize="12" style={mono}>{c.ts}</text>
      <text x={c.x + 18} y={c.y + 132} fill={c.c} fontSize="12" fontWeight="600" style={mono}>{c.msg}</text>
    </motion.g>
  );
}
export function SceneDisagree({ t }: { t: T }) {
  const k = ramp(t, 0.55, 0.8), pulse = useTransform(k, [0, 1], [0.6, 1]);
  return (
    <Svg label="Four log sources that disagree about one login">
      {CARDS.map((_, i) => <Card key={i} t={t} i={i} />)}
      <motion.g style={{ opacity: k, scale: pulse, originX: '280px', originY: '95px' }}>
        <line x1={270} y1={95} x2={290} y2={95} stroke={ROSE} strokeWidth={2} strokeDasharray="3 3" />
        <circle cx={280} cy={95} r={18} fill="#1A0F12" stroke={ROSE} strokeWidth={1.5} />
        <text x={280} y={101} textAnchor="middle" fill={ROSE} fontSize="18" fontWeight="700" style={mono}>≠</text>
      </motion.g>
      <motion.text style={{ opacity: k, ...mono }} x={280} y={372} textAnchor="middle" fill={ROSE} fontSize="12" letterSpacing="2">THE LOGIN WAS BOTH ACCEPTED AND REJECTED</motion.text>
    </Svg>
  );
}

/* 2. one timeline, honest about uncertainty --------------------------------------------------------------------------- */
const LANES = [
  { n: 'auth-01', c: ROSE, ev: [{ f: 0.47, s: -0.16 }] }, { n: 'app-srv-02', c: GREEN, ev: [{ f: 0.5, s: 0.2 }] },
  { n: 'nm-edge-1', c: STEEL, ev: [{ f: 0.3, s: 0.14 }, { f: 0.7, s: -0.1 }] }, { n: 'db-fin-01', c: AMBER, ev: [{ f: 0.82, s: -0.28 }] },
];
function Ev({ t, f, s, y, c }: { t: T; f: number; s: number; y: number; c: string }) {
  const k = ramp(t, 0.1, 0.55), u = ramp(t, 0.5, 0.8);
  const x = useTransform(k, [0, 1], [140 + 420 * (f + s), 140 + 420 * f]);
  const w = useTransform(u, [0, 1], [4, 40]), lx = useTransform(w, (v) => -v / 2);
  return (
    <motion.g style={{ x }}>
      <motion.rect y={y - 5} height={10} rx={2} fill={c} opacity={0.28} style={{ width: w, x: lx }} />
      <rect x={-4} y={y - 4} width={8} height={8} fill={c} transform={`rotate(45 0 ${y})`} />
    </motion.g>
  );
}
export function SceneTimeline({ t }: { t: T }) {
  const a = ramp(t, 0.1, 0.2), b = ramp(t, 0.62, 0.8), keep = useTransform(b, (v) => 1 - v);
  return (
    <Svg label="Events from four sources snapping onto one timeline with uncertainty bars">
      <line x1={140} y1={290} x2={560} y2={290} stroke={LINE} />
      {[0, 1, 2, 3, 4].map((i) => <g key={i}><line x1={140 + i * 105} y1={284} x2={140 + i * 105} y2={296} stroke={LINE} /><text x={140 + i * 105} y={312} textAnchor="middle" fill="#64748B" fontSize="10" style={mono}>02:1{2 + i}</text></g>)}
      {LANES.map((l, i) => (
        <g key={l.n}>
          <text x={8} y={64 + i * 56} fill={SLATE} fontSize="11" style={mono}>{l.n}</text>
          <line x1={140} y1={60 + i * 56} x2={560} y2={60 + i * 56} stroke="rgba(255,255,255,0.06)" />
          {l.ev.map((e, j) => <Ev key={j} t={t} f={e.f} s={e.s} y={60 + i * 56} c={l.c} />)}
        </g>
      ))}
      <motion.g style={{ opacity: a }}>
        <motion.text style={{ opacity: keep, ...mono }} x={8} y={352} fill="#64748B" fontSize="11">original: 2026-11-24T02:14:07.212Z</motion.text>
        <motion.text style={{ opacity: b, ...mono }} x={8} y={352} fill={AMBER} fontSize="11">normalised: 02:14:07.212 UTC   ±1.0 s uncertainty</motion.text>
      </motion.g>
    </Svg>
  );
}

/* 3. contamination --------------------------------------------------------------------------------------------------- */
const EVN = [{ n: 'auth-01.log', y: 40 }, { n: 'app-srv-02.jsonl', y: 120 }, { n: 'netmon.csv', y: 200 }, { n: 'db-fin-01.log', y: 280 }];
const CN: { n: string; y: number; from: number[]; after: 'unknown' | 'kept' | 'same' }[] = [
  { n: 'Login was valid', y: 20, from: [0, 1, 2], after: 'unknown' }, { n: 'Session attribution', y: 92, from: [1, 3], after: 'unknown' },
  { n: 'Login was rejected', y: 164, from: [0, 2], after: 'kept' }, { n: 'Record was accessed', y: 236, from: [3], after: 'kept' }, { n: 'Audit entry exists', y: 308, from: [1, 3], after: 'same' },
];
const path = (e: number, c: number) => `M170 ${EVN[e].y + 22} C 280 ${EVN[e].y + 22}, 280 ${CN[c].y + 20}, 380 ${CN[c].y + 20}`;
export function SceneContamination({ t }: { t: T }) {
  const intro = ramp(t, 0.02, 0.25), k = ramp(t, 0.42, 0.7), keep = useTransform(k, (v) => 1 - v);
  return (
    <Svg label="Marking the application log compromised changes the conclusions that depend on it">
      <motion.g style={{ opacity: intro }}>
        {CN.map((c, ci) => c.from.map((e) => {
          const bad = e === 1;
          return (<g key={`${ci}-${e}`}>
            <motion.path d={path(e, ci)} fill="none" stroke={STEEL} strokeWidth={1.4} style={{ opacity: bad ? keep : 0.7 }} />
            {bad && <motion.path d={path(e, ci)} fill="none" stroke="#4B5968" strokeWidth={1.4} strokeDasharray="2 5" style={{ opacity: k }} />}
          </g>);
        }))}
        {EVN.map((e, i) => (
          <g key={e.n}>
            <rect x={20} y={e.y} width={150} height={44} rx={3} fill={PANEL} stroke={i === 1 ? ROSE : LINE} />
            <motion.rect x={20} y={e.y} width={150} height={44} rx={3} fill="none" stroke={ROSE} strokeWidth={2} style={{ opacity: i === 1 ? k : 0 }} />
            <text x={32} y={e.y + 26} fill={SLATE} fontSize="11" style={mono}>{e.n}</text>
            {i === 1 && <motion.line x1={32} y1={e.y + 23} x2={140} y2={e.y + 23} stroke={ROSE} strokeWidth={1.5} style={{ opacity: k }} />}
          </g>))}
        {CN.map((c, i) => (
          <g key={c.n}>
            <rect x={380} y={c.y} width={170} height={40} rx={3} fill={PANEL} stroke={LINE} />
            {c.after === 'unknown' && <motion.rect x={380} y={c.y} width={170} height={40} rx={3} fill="rgba(230,162,60,0.08)" stroke={AMBER} strokeDasharray="4 3" style={{ opacity: k }} />}
            {c.after === 'kept' && <motion.rect x={380} y={c.y} width={170} height={40} rx={3} fill="rgba(66,184,131,0.08)" stroke={GREEN} style={{ opacity: k }} />}
            <text x={392} y={c.y + 17} fill="#E2E8F0" fontSize="12">{c.n}</text>
            <motion.text x={392} y={c.y + 32} fill="#64748B" fontSize="9" letterSpacing="1.5" style={{ opacity: c.after === 'same' ? 1 : keep, ...mono }}>{i === 4 ? 'OBSERVED' : 'DEPENDS ON ' + c.from.length}</motion.text>
            {c.after === 'unknown' && <motion.text x={392} y={c.y + 32} fill={AMBER} fontSize="9" letterSpacing="1.5" style={{ opacity: k, ...mono }}>UNKNOWN: SUPPORT LOST</motion.text>}
            {c.after === 'kept' && <motion.text x={392} y={c.y + 32} fill={GREEN} fontSize="9" letterSpacing="1.5" style={{ opacity: k, ...mono }}>PRESERVED: INDEPENDENT</motion.text>}
          </g>))}
      </motion.g>
      <motion.text style={{ opacity: k, ...mono }} x={20} y={372} fill={ROSE} fontSize="11" letterSpacing="1.5">APPLICATION LOG MARKED COMPROMISED</motion.text>
    </Svg>
  );
}

/* 4. blind spots ----------------------------------------------------------------------------------------------------- */
const QS = ['Auth', 'App', 'Data', 'Audit', 'Path', 'Content', 'Host', 'DNS', 'Badge', 'VPN'], HAVE = new Set([0, 1, 2, 4]);
function Count({ t, to }: { t: T; to: number }) {
  const [n, setN] = useState(0);
  useMotionValueEvent(t, 'change', (v) => setN(Math.round(Math.min(1, Math.max(0, (v - 0.1) / 0.55)) * to)));
  return <>{n}</>;
}
export function SceneBlind({ t }: { t: T }) {
  return (
    <Svg label="Four of ten investigative questions can be answered">
      <text x={10} y={96} fill="#fff" fontSize="72" fontWeight="600" style={mono}><Count t={t} to={4} /></text>
      <text x={96} y={96} fill="#64748B" fontSize="32" style={mono}>/ 10</text>
      <text x={10} y={124} fill={SLATE} fontSize="12" style={mono}>INVESTIGATIVE QUESTIONS ANSWERABLE</text>
      {QS.map((q, i) => {
        const o = ramp(t, 0.08 + i * 0.05, 0.16 + i * 0.05), on = HAVE.has(i);
        return (
          <motion.g key={q} style={{ opacity: o }}>
            <rect x={10 + i * 55} y={160} width={46} height={46} rx={3} fill={on ? 'rgba(230,162,60,0.9)' : 'none'} stroke={on ? AMBER : '#64748B'} strokeDasharray={on ? undefined : '4 3'} />
            <text x={33 + i * 55} y={188} textAnchor="middle" fill={on ? '#1A1206' : '#64748B'} fontSize="9" style={mono}>{q}</text>
          </motion.g>);
      })}
      {[['Endpoint telemetry', 'MISSING'], ['Network packet capture', 'MISSING'], ['DNS records', 'MISSING'], ['Independent audit trail', 'MISSING']].map(([n, s], i) => {
        const o = ramp(t, 0.55 + i * 0.07, 0.68 + i * 0.07);
        return <motion.g key={n} style={{ opacity: o }}><circle cx={18} cy={246 + i * 28} r={4} fill="none" stroke={AMBER} strokeDasharray="2 2" /><text x={32} y={250 + i * 28} fill="#E2E8F0" fontSize="13">{n}</text><text x={540} y={250 + i * 28} textAnchor="end" fill={AMBER} fontSize="10" letterSpacing="2" style={mono}>{s}</text></motion.g>;
      })}
    </Svg>
  );
}

/* 5. truth matrix ---------------------------------------------------------------------------------------------------- */
const MX = [{ n: 'OBSERVED', d: 'Directly supported', v: 8, c: SLATE, x: 10, y: 10 }, { n: 'CORROBORATED', d: 'Independent evidence agrees', v: 0, c: GREEN, x: 290, y: 10 }, { n: 'CONTRADICTED', d: 'Conflicting evidence', v: 2, c: ROSE, x: 10, y: 200 }, { n: 'UNKNOWN', d: 'Cannot be established', v: 7, c: AMBER, x: 290, y: 200 }];
function Cell({ t, i }: { t: T; i: number }) {
  const m = MX[i], k = ramp(t, 0.08 + i * 0.12, 0.3 + i * 0.12), y = useTransform(k, [0, 1], [18, 0]);
  const [n, setN] = useState(0);
  useMotionValueEvent(k, 'change', (v) => setN(Math.round(v * m.v)));
  return (
    <motion.g style={{ opacity: k, y }}>
      <rect x={m.x} y={m.y} width={260} height={170} rx={4} fill={PANEL} stroke={m.n === 'UNKNOWN' ? m.c : LINE} strokeDasharray={m.n === 'UNKNOWN' ? '5 4' : undefined} />
      <text x={m.x + 20} y={m.y + 34} fill={m.c} fontSize="12" fontWeight="600" letterSpacing="3" style={mono}>{m.n}</text>
      <text x={m.x + 20} y={m.y + 58} fill="#64748B" fontSize="12">{m.d}</text>
      <text x={m.x + 20} y={m.y + 130} fill="#fff" fontSize="56" fontWeight="600" style={mono}>{n}</text>
      <rect x={m.x + 20} y={m.y + 148} width={220} height={3} fill="rgba(255,255,255,0.06)" /><rect x={m.x + 20} y={m.y + 148} width={Math.max(2, (m.v / 10) * 220)} height={3} fill={m.c} />
    </motion.g>
  );
}
export function SceneMatrix({ t }: { t: T }) {
  const o = ramp(t, 0.7, 0.9);
  return (
    <Svg label="The Truth Matrix: observed, corroborated, contradicted and unknown conclusions">
      {MX.map((_, i) => <Cell key={i} t={t} i={i} />)}
      <motion.text style={{ opacity: o, ...mono }} x={280} y={376} textAnchor="middle" fill="#64748B" fontSize="10" letterSpacing="2">EXAMPLE CASE INV-2026-1147</motion.text>
    </Svg>
  );
}
