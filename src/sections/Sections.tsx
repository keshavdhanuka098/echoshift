import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Reveal, SectionHeader } from '../components/ui';
import { LogoMark, Wordmark } from '../components/Logo';
import { EDGES, NODES, TIMELINE, agreement, sha256Hex } from '../lib/engine';
import { navigate, scrollToId } from '../hooks/useRoute';
import { LINKS } from './Nav';

const wrap = 'mx-auto max-w-7xl border-t border-white/[0.09] px-5 py-20 scroll-mt-16';
const th = 'ev-label px-4 py-2 text-left font-normal';

export function Problem() {
  const items = [
    ['Logs can be rewritten', 'Privileged users and malware edit records after the fact, and each system still looks internally consistent.'],
    ['Silos hide the seams', 'No single tool compares what the door reader, the database, the VPN gateway and the audit trail each claim happened.'],
    ['Timestamps drift', 'Clock skew, replayed events and early log rotation turn timelines into fiction.'],
  ];
  return (
    <section id="problem" className={wrap}>
      <SectionHeader index="01" eyebrow="The problem" title="Manipulation hides between systems, not inside them.">
        Every system tells a plausible story on its own. The lie only shows when the stories are compared.
      </SectionHeader>
      <div className="grid gap-px overflow-hidden rounded border border-white/[0.09] bg-white/[0.09] md:grid-cols-3">
        {items.map(([t, d], i) => (
          <Reveal key={t} delay={i * 0.06} className="bg-ink p-6">
            <span className="font-mono text-[11px] text-cyan-echo">F-0{i + 1}</span>
            <h3 className="mt-3 text-base font-semibold text-slate-100">{t}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">{d}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export function Engine() {
  const { ok, total } = agreement();
  const steps: [string, string][] = [
    ['Claim extraction', 'Each log line is normalised into a claim: login granted, no session observed, record modified, audit entry written.'],
    ['Temporal and causal validation', 'Claims are placed on one UTC timeline and tested for impossible or implausible ordering.'],
    ['Missing-trace detection', 'Expected records that never appear, such as an audit entry for a database write, are surfaced as findings.'],
    ['Explainable scoring', 'Every score is shown with the records and rules behind it so an analyst can challenge it.'],
  ];
  return (
    <section id="engine" className={wrap}>
      <SectionHeader index="02" eyebrow="Consistency engine" title="One question, asked of every system: does this add up?">
        The engine normalises claims from independent sources and tests them against each other for contradiction, omission and impossibility.
      </SectionHeader>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Reveal>
          <div className="border border-white/[0.09] bg-surface">
            <div className="border-b border-white/[0.09] px-4 py-2.5"><p className="ev-label">Demo case INV-2026-1152 · link review</p></div>
            <div className="flex items-baseline gap-3 px-4 pt-5">
              <span className="font-mono text-3xl font-semibold text-slate-100">{ok}<span className="text-slate-500"> / {total}</span></span>
              <span className="text-sm text-slate-400">source links agree</span>
            </div>
            <div className="px-4 pb-5 pt-4" role="img" aria-label={`${ok} of ${total} source links agree`}>
              <div className="flex gap-1">
                {EDGES.map((e, i) => <span key={i} className={`h-1.5 flex-1 ${e.status === 'ok' ? 'bg-emerald-400' : 'bg-rose-500'}`} />)}
              </div>
              <ul className="mt-4 space-y-2">
                {EDGES.map((e, i) => (
                  <li key={i} className="flex items-start gap-3 text-[13px] leading-snug text-slate-300">
                    <span className={`mt-px shrink-0 font-mono text-[10px] uppercase tracking-wider ${e.status === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>{e.status === 'ok' ? 'Agree' : 'Conflict'}</span>{e.note}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
        <ol className="divide-y divide-white/[0.09] border-y border-white/[0.09]">
          {steps.map(([t, d], i) => (
            <Reveal key={t} delay={i * 0.05}>
              <li className="grid grid-cols-[36px_1fr] gap-3 py-4"><span className="font-mono text-xs text-cyan-echo">0{i + 1}</span>
                <span><span className="block text-sm font-semibold text-slate-100">{t}</span><span className="mt-1 block text-sm leading-relaxed text-slate-400">{d}</span></span></li>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

const GPOS: Record<string, { x: number; y: number }> = { vpn: { x: 400, y: 62 }, acc: { x: 120, y: 196 }, db: { x: 400, y: 252 }, rot: { x: 680, y: 196 }, aud: { x: 680, y: 352 } };
const CW = 176, CH = 60;

export function GraphPreview() {
  const [hover, setHover] = useState<number | null>(null);
  const [node, setNode] = useState<string | null>(null);
  const edgeOn = (i: number) => hover === i || (node !== null && (EDGES[i].a === node || EDGES[i].b === node));
  const active = hover !== null || node !== null;
  const nodeOn = (id: string) => !active || (hover !== null ? EDGES[hover].a === id || EDGES[hover].b === id : id === node || EDGES.some((e) => (e.a === node && e.b === id) || (e.b === node && e.a === id)));
  const conflicts = EDGES.filter((e) => e.status === 'conflict').length;
  const shown = hover !== null ? EDGES[hover] : null;
  return (
    <section id="graph" className={wrap}>
      <SectionHeader index="03" eyebrow="Evidence graph" title="See the contradictions as a map.">
        Hover or focus a link, or select an event, to see what it connects to. Red dashed links are conflicts; green links agree. Events come from the demo case.
      </SectionHeader>
      <Reveal>
        <div className="brackets border border-white/[0.12] bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.09] px-4 py-3 font-mono text-[11px] uppercase tracking-widest text-slate-400">
            <span>INV-2026-1152 · {NODES.length} events · {EDGES.length} links</span>
            <span className="flex items-center gap-4">
              <span className="flex items-center gap-1.5"><span className="inline-block h-0 w-5 border-t-2 border-emerald-400/70" />Agrees ({EDGES.length - conflicts})</span>
              <span className="flex items-center gap-1.5"><span className="inline-block h-0 w-5 border-t-2 border-dashed border-rose-400" />Conflict ({conflicts})</span>
            </span>
          </div>
          <div className="overflow-x-auto p-2 md:p-4">
            <svg viewBox="0 0 800 410" className="mx-auto w-full min-w-[640px]" role="group" aria-label="Evidence graph of demo case INV-2026-1152" onClick={() => setNode(null)}>
              <defs>
                <pattern id="gp-grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="rgba(255,255,255,0.035)" /></pattern>
              </defs>
              <rect width="800" height="410" fill="url(#gp-grid)" />
              {EDGES.map((e, i) => {
                const a = GPOS[e.a], b = GPOS[e.b], bad = e.status === 'conflict', on = edgeOn(i), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                const dim = active && !on;
                return (
                  <motion.g key={i} tabIndex={0} role="button" aria-label={`${bad ? 'Conflict' : 'Agreement'}: ${e.note}`} className="cursor-pointer outline-none"
                    initial={{ opacity: 0 }} whileInView={{ opacity: dim ? 0.18 : 1 }} animate={{ opacity: dim ? 0.18 : 1 }} viewport={{ once: true }} transition={{ delay: 0.3 + i * 0.12, duration: 0.5 }}
                    onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={(ev) => ev.stopPropagation()}>
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth="22" />
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={bad ? '#E05252' : '#42B883'} strokeWidth={on ? 2.6 : 1.5} strokeDasharray={bad ? '6 5' : undefined} opacity={bad ? 0.95 : 0.7} />
                    <circle cx={mx} cy={my} r={on ? 11 : 9} fill="#0B1118" stroke={bad ? '#E05252' : '#42B883'} strokeWidth="1.5" />
                    <text x={mx} y={my + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill={bad ? '#E05252' : '#42B883'}>{bad ? '≠' : '✓'}</text>
                  </motion.g>
                );
              })}
              {NODES.map((n) => <rect key={`bk-${n.id}`} x={GPOS[n.id].x - CW / 2} y={GPOS[n.id].y - CH / 2} width={CW} height={CH} rx="3" fill="#0B1118" />)}
              {NODES.map((n, i) => {
                const p = GPOS[n.id], sel = node === n.id, on = nodeOn(n.id);
                const hot = EDGES.some((e) => e.status === 'conflict' && (e.a === n.id || e.b === n.id));
                return (
                  <motion.g key={n.id} tabIndex={0} role="button" aria-pressed={sel} aria-label={`${n.label}, ${n.sys}, ${n.t}`} className="cursor-pointer outline-none"
                    initial={{ opacity: 0, y: 10 }} whileInView={{ y: 0 }} animate={{ opacity: on ? 1 : 0.3 }} viewport={{ once: true }} transition={{ delay: i * 0.1, duration: 0.45 }}
                    onClick={(ev) => { ev.stopPropagation(); setNode(sel ? null : n.id); }} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setNode(sel ? null : n.id); } }}>
                    <rect x={p.x - CW / 2} y={p.y - CH / 2} width={CW} height={CH} rx="3" fill="#121B26" stroke={sel ? '#E6A23C' : 'rgba(255,255,255,0.16)'} strokeWidth={sel ? 1.8 : 1} />
                    <rect x={p.x - CW / 2} y={p.y - CH / 2} width="3" height={CH} fill={hot ? '#E05252' : '#E6A23C'} />
                    <text x={p.x - CW / 2 + 14} y={p.y - 11} fill="#8794A3" fontSize="8.5" letterSpacing="1.4" fontFamily="'JetBrains Mono', monospace">{n.sys.toUpperCase()}</text>
                    <text x={p.x - CW / 2 + 14} y={p.y + 6} fill="#E5EAF0" fontSize="12" fontWeight="500">{n.label}</text>
                    <text x={p.x - CW / 2 + 14} y={p.y + 21} fill="#E6A23C" fontSize="9.5" fontFamily="'JetBrains Mono', monospace">{n.t}</text>
                  </motion.g>
                );
              })}
            </svg>
          </div>
          <div className="min-h-14 border-t border-white/[0.09] px-4 py-3 text-center font-mono text-xs text-slate-400" aria-live="polite">
            {shown ? <span className={shown.status === 'conflict' ? 'text-rose-300' : 'text-emerald-300'}>{shown.status === 'conflict' ? 'CONFLICT: ' : 'AGREES: '}<span className="text-slate-300">{shown.note}</span></span>
              : node ? <span>{NODES.find((n) => n.id === node)!.label}: connected to {EDGES.filter((e) => e.a === node || e.b === node).length} link(s). Select it again or click the background to clear.</span>
              : 'Hover or focus a connection, or select an event, to inspect it'}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

export function Reconstruction() {
  return (
    <section id="reconstruction" className={wrap}>
      <SectionHeader index="04" eyebrow="Incident reconstruction" title="Rebuild what happened, second by second.">
        Fragments from every source are merged into one UTC timeline, with gaps and contradictions marked. 2026-11-24, demo case INV-2026-1152.
      </SectionHeader>
      <Reveal>
        <div className="overflow-x-auto border border-white/[0.09] bg-surface">
          <table className="w-full min-w-[640px] text-left">
            <thead><tr className="border-b border-white/[0.09]"><th className={th}>Time (UTC)</th><th className={th}>Source</th><th className={th}>Evidence</th><th className={th}>Event</th><th className={th}>Flag</th></tr></thead>
            <tbody>
              {TIMELINE.map((e) => (
                <tr key={e.t} className="border-b border-white/[0.06] last:border-0 align-top">
                  <td className="px-4 py-3 font-mono text-xs text-amber-300">{e.t}</td>
                  <td className="px-4 py-3 text-xs text-slate-300">{e.sys}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-400">{e.ev}</td>
                  <td className="px-4 py-3 text-[13px] leading-snug text-slate-200">{e.text}</td>
                  <td className="px-4 py-3">{e.flag ? <span className="border border-amber-400/40 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-amber-300">Anomaly</span> : <span className="font-mono text-[10px] text-slate-600">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
    </section>
  );
}

export function Assistant() {
  const lines = [
    ['you', 'Why was record #4471 changed with no audit entry?'],
    ['ai', 'The UPDATE at 02:15:30Z (EV-1152-DB, seq 5521) has no matching audit entry. The audit sequence jumps from 1180 to 1203 across that moment (EV-1152-AUD). It followed a VPN session from an unregistered device (EV-1152-VPN).'],
    ['ai', 'These findings are consistent with audit suppression, but they do not by themselves identify who acted. Suggested next step: compare device UNREGISTERED-9c1e with prior sessions for e.lindqvist.'],
  ];
  return (
    <section id="assistant" className={wrap}>
      <SectionHeader index="05" eyebrow="AI forensic assistant" title="Ask the evidence. Get reasoning you can check.">
        Answers cite the records behind them and separate what the evidence shows from what it only suggests.
      </SectionHeader>
      <Reveal>
        <div className="max-w-3xl border border-white/[0.09] bg-surface">
          <div className="border-b border-white/[0.09] px-4 py-2.5"><p className="ev-label">Example exchange · demo case INV-2026-1152</p></div>
          <div className="space-y-3 p-4">
            {lines.map(([who, text], i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 6 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.15 }}
                className={`max-w-[92%] px-4 py-3 text-sm leading-relaxed ${who === 'you' ? 'ml-auto border border-cyan-echo/30 bg-cyan-echo/[0.06] text-slate-100' : 'border border-white/[0.09] bg-ink text-slate-300'}`}>
                <span className="ev-label mb-1 block">{who === 'you' ? 'Analyst' : 'Assistant'}</span>{text}
              </motion.div>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

const BASE = 'ts=2026-11-24T02:14:07Z reader=reader-3B badge=#2291 user=e.lindqvist door="Door 3B" result=BADGE ACCEPTED';
export function Integrity() {
  const [text, setText] = useState(BASE);
  const [base, setBase] = useState('');
  const [hash, setHash] = useState('');
  const [err, setErr] = useState(false);
  useEffect(() => { sha256Hex(BASE).then(setBase).catch(() => setErr(true)); }, []);
  useEffect(() => { sha256Hex(text).then(setHash).catch(() => setErr(true)); }, [text]);
  const changed = hash !== '' && base !== '' && hash !== base;
  return (
    <section id="integrity" className={wrap}>
      <SectionHeader index="06" eyebrow="Evidence integrity" title="Change one character. The fingerprint changes completely.">
        Evidence is fingerprinted with SHA-256 so tampering is mathematically visible. This runs live in your browser on a record from the demo case.
      </SectionHeader>
      <Reveal>
        <div className="max-w-3xl border border-white/[0.09] bg-surface p-5">
          <label htmlFor="ev" className="ev-label">Evidence record · EV-1152-ACC · line 3</label>
          <textarea id="ev" value={text} onChange={(e) => setText(e.target.value)} rows={3} spellCheck={false}
            className="mt-2 w-full resize-none rounded border border-white/10 bg-ink p-3 font-mono text-[13px] leading-relaxed text-slate-100 outline-none focus:border-cyan-echo/70" />
          <p className="ev-label mt-4">SHA-256</p>
          <div className="mt-1.5 break-all font-mono text-sm leading-relaxed" aria-live="polite">
            {err ? <span className="text-slate-500">Hashing requires a secure (HTTPS or localhost) context.</span>
              : hash.split('').map((ch, i) => <span key={i} className={base[i] !== ch ? 'text-rose-400' : 'text-emerald-400/90'}>{ch}</span>)}
          </div>
          <p className={`mt-4 border-t border-white/[0.09] pt-3 font-mono text-xs ${changed ? 'text-rose-400' : 'text-emerald-400'}`}>{changed ? '✕ Integrity broken: record differs from the sealed original' : '✓ Matches sealed original'}</p>
        </div>
      </Reveal>
    </section>
  );
}

export function Architecture() {
  const layers = [
    ['Ingest', ['Log files: JSONL, CSV, key=value, text', 'Source auto-identification', 'SHA-256 at ingestion']],
    ['Normalize', ['Entity resolution', 'UTC time alignment', 'Claim extraction']],
    ['Correlate', ['Consistency engine', 'Evidence graph', 'Evidence DNA']],
    ['Reason', ['Forensic assistant', 'Reconstruction and attack reversal', 'Exportable reports']],
  ] as const;
  return (
    <section id="architecture" className={wrap}>
      <SectionHeader index="07" eyebrow="Architecture" title="A pipeline built for provable conclusions." />
      <div className="grid gap-px overflow-hidden rounded border border-white/[0.09] bg-white/[0.09] md:grid-cols-4">
        {layers.map(([name, items], i) => (
          <Reveal key={name} delay={i * 0.06} className="bg-ink p-5">
            <span className="font-mono text-[11px] text-cyan-echo">STAGE 0{i + 1}</span>
            <h3 className="mt-2 text-base font-semibold text-slate-100">{name}</h3>
            <ul className="mt-3 space-y-1.5 text-sm text-slate-400">{items.map((x) => <li key={x} className="flex gap-2"><span aria-hidden className="text-steel">▸</span>{x}</li>)}</ul>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

const CREATORS = [
  { name: 'Keshov Dhanuka', photo: 'team/keshov-dhanuka.jpg', role: 'Founder & Frontend Lead', focus: 'Concept, product vision and the complete frontend experience', phone: '+91 8420930585', tel: '+918420930585', linkedin: 'https://www.linkedin.com/in/keshov-dhanuka-439844355/', instagram: 'https://www.instagram.com/keshav_dhanuka___/', email: 'keshovdhanuka74@gmail.com' },
  { name: 'Swasti Jha', photo: 'team/swasti-jha.jpg', role: 'Backend & AI Model Lead', focus: 'Backend systems and end-to-end model training', phone: '+91 9330577191', tel: '+919330577191', linkedin: 'https://www.linkedin.com/in/swasti-jha-097132344/', instagram: 'https://www.instagram.com/swasti7642/', email: 'swastijha77@gmail.com' },
];

export function Footer() {
  return (
    <footer className="border-t border-white/[0.09] bg-surface">
      <div className="mx-auto max-w-7xl px-5 py-14">
        <div className="flex flex-col justify-between gap-10 md:flex-row">
          <div className="max-w-xs"><div className="flex items-center gap-3"><LogoMark size={32} /><Wordmark className="text-sm" /></div>
            <p className="mt-4 text-sm text-slate-500">Don't trust the record. Verify the reality.</p></div>
          <ul className="grid grid-cols-2 gap-x-12 gap-y-2 text-sm text-slate-400">
            {LINKS.map(([id, l]) => <li key={id}><button type="button" onClick={() => scrollToId(id)} className="hover:text-white">{l}</button></li>)}
            <li><button type="button" onClick={() => navigate('investigate')} className="text-cyan-echo hover:underline">Launch Investigation</button></li>
          </ul>
        </div>

        <div className="mt-12 border-t border-white/[0.09] pt-10" aria-labelledby="made-by">
          <p id="made-by" className="text-center font-mono text-[11px] uppercase tracking-[0.3em] text-slate-500">Designed &amp; built by both of us</p>
          <div className="mx-auto mt-8 grid max-w-3xl gap-6 sm:grid-cols-2">
            {CREATORS.map((c) => (
              <div key={c.name} className="rounded border border-white/[0.09] bg-ink p-6 text-center">
                <img src={`${import.meta.env.BASE_URL}${c.photo}`} alt={`Portrait of ${c.name}`} width={96} height={96} loading="lazy" className="mx-auto h-24 w-24 rounded border border-white/15 object-cover" />
                <p className="mt-4 text-lg font-semibold text-white">{c.name}</p>
                <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-slate-500">{c.role}</p>
                <p className="mx-auto mt-3 max-w-[16rem] text-xs leading-relaxed text-slate-400">{c.focus}</p>
                <a href={`tel:${c.tel}`} className="mt-2 block text-sm text-slate-300 hover:text-cyan-echo">{c.phone}</a>
                <a href={`mailto:${c.email}`} className="mt-1 block break-all text-xs text-slate-400 hover:text-cyan-echo">{c.email}</a>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <a href={c.linkedin} target="_blank" rel="noopener noreferrer" className="rounded border border-cyan-echo/30 px-3 py-1.5 text-xs text-cyan-echo hover:bg-cyan-echo/10">LinkedIn <span aria-hidden>↗</span><span className="sr-only"> profile of {c.name}, opens in a new tab</span></a>
                  <a href={c.instagram} target="_blank" rel="noopener noreferrer" className="rounded border border-cyan-echo/30 px-3 py-1.5 text-xs text-cyan-echo hover:bg-cyan-echo/10">Instagram <span aria-hidden>↗</span><span className="sr-only"> profile of {c.name}, opens in a new tab</span></a>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-sm text-slate-400">Made by Keshov Dhanuka (Founder &amp; Frontend) &amp; Swasti Jha (Backend &amp; AI Models)</p>
        </div>
        <p className="mt-10 text-center font-mono text-xs text-slate-600">© {new Date().getFullYear()} ECHOSHIFT. All rights reserved.</p>
      </div>
    </footer>
  );
}
