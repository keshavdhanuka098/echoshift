import { Info, Pause, Pin, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Btn, PageHeader, Panel, Textarea, cx } from '../components/dash/kit';
import { CiteList, InfoNote, ScoreBar, ScoreInfo, SimBadge, VerdictIcon, stateWord } from '../components/dash/forensic';
import { ASSUMPTION_KEYS, INDICATORS, type Cluster, type SourceRecord } from '../lib/forensics/consistency';
import { fmtTime, pct } from '../lib/forensics/format';
import { HYP_ORDER, isUndecided, reconstruct, roleOfRecord, type Expectation, type HId, type Role, type WIHypothesis, type WhatIf } from '../lib/forensics/hypotheses';
import { SOURCE_LABEL } from '../lib/forensics/sources';
import type { EvidenceItem, AssumptionKey } from '../lib/forensics/types';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { patchReport, setAssumptions, toast } from '../store/workspace';
import { ClusterPicker, NoCase, NoComparable, NoEvidence, SourceIcon, TLGlyph, pickCluster, useCase } from './common';

const ROLE_COLOR: Record<Role, string> = { supports: '#42B883', contradicts: '#EA8585', mixed: '#EDBE6E', neutral: '#64748B' };
const ROLE_WORD: Record<Role, string> = { supports: 'supports', contradicts: 'contradicts', mixed: 'mixed', neutral: 'neutral' };
const KIND_TONE = { benign: 'emerald', malicious: 'rose', coverage: 'amber' } as const;

export default function ReconstructionLab({ route }: { route: WRoute }) {
  void route;
  const { s, inv, ev, analysis } = useCase();
  const [cid, setCid] = useState('');
  const [hid, setHid] = useState<HId | null>(null);
  const [info, setInfo] = useState(false);
  const [base, setBase] = useState<Record<string, number> | null>(null);
  const c = pickCluster(analysis, cid);
  const A = inv ? s.assumptions[inv.id] ?? {} : {};
  const w = useMemo(() => (c ? reconstruct(ev, c, A) : null), [ev, c, A]);
  const ranked = useMemo(() => (w ? [...w.hypotheses].sort((a, b) => b.score - a.score) : []), [w]);

  if (!inv) return <NoCase />;
  const head = <PageHeader title="What-If Forensic Reconstruction" sub="Test competing explanations for the same incident. Switch hypotheses to see which evidence supports, contradicts or is missing, and watch the graph and timeline change." actions={<><SimBadge /><Btn size="sm" onClick={() => setInfo(true)}><Info size={14} />Simulated vs calibrated</Btn></>} />;
  if (!ev.length) return <>{head}<NoEvidence what="The reconstruction" /></>;
  if (!c || !w) return <>{head}<NoComparable /></>;
  const h = w.hypotheses.find((x) => x.id === (hid ?? ranked[0].id)) ?? ranked[0];
  const working = s.reports[inv.id]?.workingHypothesis;

  const toggle = (k: AssumptionKey) => {
    setBase(Object.fromEntries(w.hypotheses.map((x) => [x.id, x.score])));
    setAssumptions(inv.id, { ...A, [k]: !A[k] });
  };

  return (
    <>
      {head}
      <ScoreInfo open={info} onClose={() => setInfo(false)} />
      <div className="mb-4"><ClusterPicker analysis={analysis} value={c.id} onChange={(v) => { setCid(v); setHid(null); setBase(null); }} /></div>

      <section aria-label="Premise" className="glass mb-5 rounded p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-cyan-echo">Premise · {c.subject}</p>
        {w.nothingToExplain
          ? <p className="mt-1 text-sm text-slate-300">The sources for this activity agree, so there is no discrepancy for competing explanations to account for. Add evidence or analyst findings to test further.</p>
          : <p className="mt-1 text-sm text-slate-200">{w.premise}</p>}
        <p className="mt-2 text-xs text-slate-500">{SOURCE_LABEL_LIST(ev, c)}</p>
      </section>

      {!w.nothingToExplain && <>
        <HypothesisTabs w={w} selected={h.id} onSelect={setHid} base={base} working={working?.id} />
        {isUndecided(w) && <div className="mb-5"><InfoNote tone="warn">The top two explanations are within 12 points of each other. The evidence does not yet separate them. The “Missing evidence” list shows what would.</InfoNote></div>}

        <div className="mb-5 grid gap-5 xl:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            <Detail key={h.id} h={h} ev={ev} working={working?.id === h.id ? working : undefined} onPin={(note) => { patchReport(inv.id, { workingHypothesis: { id: h.id, note, at: Date.now() } }); toast('ok', `${h.id} marked as the working hypothesis. It will appear in the report.`); }}
              onUnpin={() => { patchReport(inv.id, { workingHypothesis: undefined }); toast('info', 'Working hypothesis cleared'); }} />
          </div>
          <div className="space-y-5">
            <Findings A={A} onToggle={toggle} base={base} onReset={() => setBase(null)} />
            <Panel title="Alternative explanations" eyebrow={h.id}>
              <ul className="space-y-2 text-xs text-slate-300">{h.alternatives.map((x) => <li key={x} className="flex gap-2"><span className="text-slate-600">•</span>{x}</li>)}</ul>
              {ranked.filter((x) => x.id !== h.id).length > 0 && <p className="mt-3 border-t border-white/10 pt-3 text-xs text-slate-500">Other listed explanations: {ranked.filter((x) => x.id !== h.id).map((x) => `${x.id} ${pct(x.score)}`).join(' · ')}</p>}
            </Panel>
          </div>
        </div>

        <div className="mb-5 grid gap-5 lg:grid-cols-2">
          <Panel title="Evidence graph" eyebrow={`Under ${h.id}`} actions={<Legend />}><HypGraph w={w} h={h} ev={ev} c={c} /></Panel>
          <Panel title="Reconstructed timeline" eyebrow={`Under ${h.id}`} actions={<Legend inferred />}><HypTimeline h={h} c={c} ev={ev} tz={s.settings.tz} /></Panel>
        </div>

        <Panel title="Hypothesis comparison matrix" eyebrow="Every expected observation, every explanation" className="mb-5"><Matrix w={w} selected={h.id} onSelect={setHid} /></Panel>
      </>}

      <Replay c={c} ev={ev} h={w.nothingToExplain ? null : h} tz={s.settings.tz} />
    </>
  );
}
const SOURCE_LABEL_LIST = (ev: EvidenceItem[], c: Cluster) => `Compared sources: ${c.sourceIds.map((id) => ev.find((e) => e.id === id)?.sourceName.split(' · ')[0]).filter(Boolean).join(', ')}.`;
const Legend = ({ inferred }: { inferred?: boolean }) => (
  <span className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
    {(['supports', 'contradicts', 'mixed', 'neutral'] as Role[]).map((r) => <span key={r} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: ROLE_COLOR[r] }} />{ROLE_WORD[r]}</span>)}
    {inferred && <span className="flex items-center gap-1"><span className="h-2 w-2 rotate-45 bg-violet-echo" />inferred</span>}
  </span>
);

/* ---------------- tabs ---------------- */
function HypothesisTabs({ w, selected, onSelect, base, working }: { w: WhatIf; selected: HId; onSelect: (i: HId) => void; base: Record<string, number> | null; working?: string }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? 3 : (i + (e.key === 'ArrowRight' ? 1 : 3)) % 4;
    onSelect(HYP_ORDER[n]); refs.current[HYP_ORDER[n]]?.focus();
  };
  return (
    <div role="tablist" aria-label="Competing hypotheses" className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {HYP_ORDER.map((id, i) => {
        const h = w.hypotheses.find((x) => x.id === id)!;
        const on = id === selected, d = base ? h.score - base[id] : 0;
        return (
          <button key={id} ref={(el) => { refs.current[id] = el; }} role="tab" id={`tab-${id}`} aria-selected={on} aria-controls="hyp-panel" tabIndex={on ? 0 : -1} type="button" onClick={() => onSelect(id)} onKeyDown={(e) => onKey(e, i)}
            className={cx('rounded-2xl border p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70', on ? 'border-cyan-echo/60 bg-cyan-echo/10 shadow-glow' : 'border-white/10 bg-white/[0.02] hover:border-white/25')}>
            <span className="flex items-center justify-between gap-2"><span className="font-mono text-xs text-cyan-echo">{id}</span>
              <span className="flex items-center gap-1.5">{working === id && <Badge tone="cyan"><Pin size={9} />working</Badge>}<Badge tone={KIND_TONE[h.kind]}>{h.kind === 'coverage' ? 'evidence gap' : h.kind}</Badge></span></span>
            <span className="mt-2 block min-h-[2.6rem] text-sm font-medium leading-snug text-white">{h.title}</span>
            <span className="mt-3 flex items-baseline justify-between"><span className="font-mono text-2xl font-semibold text-white">{pct(h.score)}</span>
              <span className="text-[10px] uppercase tracking-widest text-violet-300">simulated</span></span>
            <span className="mt-1.5 block"><ScoreBar value={h.score} tone={h.kind === 'malicious' ? 'rose' : 'cyan'} label={h.title} /></span>
            <span className="mt-2 flex items-center justify-between text-[11px] text-slate-400"><span>{h.supporting.length} for · {h.contradicting.length} against · {h.missing.length} missing</span>
              {base && Math.abs(d) >= 0.005 && <span className={d > 0 ? 'text-emerald-300' : 'text-rose-300'} aria-label={`${d > 0 ? 'up' : 'down'} ${Math.abs(Math.round(d * 100))} points`}>{d > 0 ? '▲' : '▼'} {Math.abs(Math.round(d * 100))}</span>}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- detail ---------------- */
function ExpList({ items, ev, empty }: { items: Expectation[]; ev: EvidenceItem[]; empty: string }) {
  void ev;
  if (!items.length) return <p className="text-xs text-slate-600">{empty}</p>;
  return (
    <ul className="space-y-3">{items.map((e) => (
      <li key={e.probe + e.expect} className="flex gap-2.5 text-xs"><VerdictIcon v={e.verdict} />
        <span className="min-w-0"><span className="block text-slate-200">{e.text}</span><span className="block text-slate-500">{e.note}</span>
          {e.collect && e.verdict === 'missing' && <span className="mt-1 block text-amber-200/90">Needed: {e.collect}</span>}
          {e.alsoExplainedBy.length > 0 && <span className="mt-1 block text-slate-500">Also fits: {e.alsoExplainedBy.join(', ')}</span>}
          <CiteList cites={[...e.eventIds.slice(0, 3).map((id) => { const f = ev.find((x) => x.events.some((y) => y.id === id)); const l = f?.events.find((y) => y.id === id); return { evidenceId: f?.id ?? '', eventId: id, label: f ? `${f.name}:${l?.line}` : id }; }),
            ...e.evidenceIds.filter((id) => !e.eventIds.some((x) => ev.find((f) => f.id === id)?.events.some((y) => y.id === x))).slice(0, 2).map((id) => ({ evidenceId: id, label: ev.find((f) => f.id === id)?.name ?? id }))].filter((x) => x.evidenceId)} /></span></li>))}</ul>
  );
}
function Detail({ h, ev, working, onPin, onUnpin }: { h: WIHypothesis; ev: EvidenceItem[]; working?: { note: string }; onPin: (note: string) => void; onUnpin: () => void }) {
  const [note, setNote] = useState(working?.note ?? '');
  return (
    <Panel title={<span id="hyp-title">{h.id}. {h.title}</span>} eyebrow="Selected hypothesis" actions={<SimBadge />}>
      <div id="hyp-panel" role="tabpanel" aria-labelledby={`tab-${h.id}`}>
        <p className="text-sm text-slate-300">{h.summary}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-400">
          <span>Simulated score <b className="font-mono text-white">{pct(h.score)}</b></span>
          <span>Checkable with evidence supplied <b className="font-mono text-white">{pct(h.coverage)}</b></span>
          <span>{h.expectations.length} expected observations</span>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          <div><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-emerald-300">Supporting evidence ({h.supporting.length})</p><ExpList items={h.supporting} ev={ev} empty="Nothing observed supports this explanation." /></div>
          <div><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-rose-300">Contradicting evidence ({h.contradicting.length})</p><ExpList items={h.contradicting} ev={ev} empty="Nothing observed contradicts this explanation." /></div>
          <div><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-amber-300">Missing evidence ({h.missing.length})</p><ExpList items={h.missing} ev={ev} empty="Every expected observation could be checked." /></div>
        </div>
        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">Expected observations if {h.id} were true</p>
          <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-widest text-slate-500"><tr><th className="py-1 pr-2">Expect</th><th className="pr-2">Observation</th><th className="pr-2">Found</th><th>Result</th></tr></thead>
            <tbody>{h.expectations.map((e) => (
              <tr key={e.probe + e.expect} className="border-t border-white/5 align-top"><td className="py-1.5 pr-2 font-mono text-slate-500">{e.expect}</td><td className="pr-2 text-slate-200">{e.text}</td><td className="pr-2 text-slate-400">{stateWord(e.state)}</td>
                <td><span className="flex items-center gap-1.5"><VerdictIcon v={e.verdict} size={13} /><span className="text-slate-400">{e.verdict}{e.verdict !== 'missing' && ` (${e.contribution > 0 ? '+' : ''}${e.contribution.toFixed(2)})`}</span></span></td></tr>))}</tbody>
          </table></div>
        </div>
        {h.nextTests.length > 0 && <div className="mt-4"><p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-slate-500">How to test it</p><ul className="space-y-1 text-xs text-slate-300">{h.nextTests.map((t) => <li key={t} className="flex gap-2"><span className="text-slate-600">→</span>{t}</li>)}</ul></div>}
        <div className="mt-5 border-t border-white/10 pt-4">
          <Textarea label="Why you are working on this explanation (optional, shown in the report)" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[64px]" maxLength={500} />
          <div className="mt-2 flex gap-2"><Btn size="sm" variant="primary" onClick={() => onPin(note.trim())}><Pin size={13} />{working ? 'Update working hypothesis' : 'Mark as working hypothesis'}</Btn>
            {working && <Btn size="sm" onClick={() => { onUnpin(); setNote(''); }}>Clear</Btn>}</div>
          <p className="mt-2 text-[11px] text-slate-500">A working hypothesis is your own bookmark. It does not change any score and is not a finding.</p>
        </div>
      </div>
    </Panel>
  );
}

function Findings({ A, onToggle, base, onReset }: { A: Partial<Record<AssumptionKey, boolean>>; onToggle: (k: AssumptionKey) => void; base: Record<string, number> | null; onReset: () => void }) {
  return (
    <Panel title="Analyst findings (what-if)" eyebrow="Change the evidence">
      <p className="mb-3 text-xs text-slate-400">Switch on something you have learned outside the logs and see how every explanation moves. Findings are saved with the case and feed the Consistency Engine and the report.</p>
      <ul className="space-y-2">{ASSUMPTION_KEYS.map((k) => (
        <li key={k}><label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/10 p-2.5 text-xs hover:border-white/25">
          <input type="checkbox" checked={!!A[k]} onChange={() => onToggle(k)} className="mt-0.5 h-4 w-4 accent-cyan-400" /><span className="text-slate-200">{INDICATORS[k].label}</span></label></li>))}</ul>
      {base && <Btn size="sm" className="mt-3" onClick={onReset}><RotateCcw size={13} />Stop comparing to previous</Btn>}
    </Panel>
  );
}

/* ---------------- matrix ---------------- */
function Matrix({ w, selected, onSelect }: { w: WhatIf; selected: HId; onSelect: (i: HId) => void }) {
  const rows = [...new Map(w.hypotheses.flatMap((h) => h.expectations).map((e) => [e.probe, e])).values()];
  const pr = new Map(w.probes.map((p) => [p.id, p]));
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs">
      <thead><tr className="text-[10px] uppercase tracking-widest text-slate-500"><th className="py-2 pr-3">Observation</th><th className="pr-3">Found</th>
        {HYP_ORDER.map((id) => <th key={id} className="px-2 text-center"><button type="button" onClick={() => onSelect(id)} className={cx('rounded px-2 py-0.5 font-mono', id === selected ? 'bg-cyan-echo/15 text-cyan-echo' : 'hover:text-white')}>{id}</button></th>)}</tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.probe} className="border-t border-white/5"><td className="py-2 pr-3 text-slate-200">{pr.get(r.probe)?.label}</td><td className="pr-3 text-slate-400">{stateWord(pr.get(r.probe)?.state ?? 'na')}</td>
          {HYP_ORDER.map((id) => { const e = w.hypotheses.find((x) => x.id === id)!.expectations.find((x) => x.probe === r.probe);
            return <td key={id} className={cx('px-2 text-center', id === selected && 'bg-cyan-echo/5')}>{e ? <span className="inline-flex items-center justify-center"><VerdictIcon v={e.verdict} /></span> : <span className="text-slate-700" aria-label="not relevant">–</span>}</td>; })}</tr>))}
        <tr className="border-t border-white/10 font-medium"><td className="py-2 pr-3 text-white">Simulated score</td><td />{HYP_ORDER.map((id) => <td key={id} className="px-2 text-center font-mono text-white">{pct(w.hypotheses.find((x) => x.id === id)!.score)}</td>)}</tr></tbody>
    </table></div>
  );
}

/* ---------------- graph ---------------- */
function HypGraph({ w, h, ev, c }: { w: WhatIf; h: WIHypothesis; ev: EvidenceItem[]; c: Cluster }) {
  const nodes = ev.slice(0, 8);
  const ghosts = [...new Map(h.missing.filter((m) => m.collect).map((m) => [m.collect!, m])).values()].slice(0, 4);
  const cx0 = 320, cy0 = 190;
  const pos = (i: number, n: number, rx: number, ry: number, off = -Math.PI / 2) => ({ x: cx0 + rx * Math.cos(off + (i / Math.max(1, n)) * Math.PI * 2), y: cy0 + ry * Math.sin(off + (i / Math.max(1, n)) * Math.PI * 2) });
  const P = new Map(nodes.map((e, i) => [e.id, pos(i, nodes.length, 230, 125)]));
  const roleOf = (id: string): Role => h.evidenceRoles[id] ?? 'neutral';
  const short = (s: string, n = 18) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  void w;
  return (
    <>
      <svg viewBox="0 0 640 380" role="img" aria-label={`Evidence graph under ${h.id}: ${nodes.map((e) => `${e.name} ${roleOf(e.id)}`).join(', ')}`} className="h-auto w-full">
        {c.contradictions.map((x) => { const a = P.get(x.a.evidenceId), b = P.get(x.b.evidenceId); return a && b ? <line key={x.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#EA8585" strokeOpacity=".45" strokeDasharray="4 4" /> : null; })}
        {c.relations.map((x) => { const a = P.get(x.a.evidenceId), b = P.get(x.b.evidenceId); return a && b ? <line key={x.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#42B883" strokeOpacity=".3" /> : null; })}
        {nodes.map((e) => { const p = P.get(e.id)!; return <line key={e.id} x1={cx0} y1={cy0} x2={p.x} y2={p.y} stroke={ROLE_COLOR[roleOf(e.id)]} strokeWidth={roleOf(e.id) === 'neutral' ? 1 : 2.5} strokeOpacity={roleOf(e.id) === 'neutral' ? 0.35 : 0.9} className="transition-all duration-500 motion-reduce:transition-none" />; })}
        {ghosts.map((g, i) => { const p = pos(i, ghosts.length, 110, 50, Math.PI / 4); return <g key={g.collect}><line x1={cx0} y1={cy0} x2={p.x} y2={p.y} stroke="#E6A23C" strokeDasharray="3 5" strokeOpacity=".6" />
          <g transform={`translate(${p.x - 62},${p.y - 16})`}><rect width="124" height="32" rx="8" fill="none" stroke="#E6A23C" strokeDasharray="4 3" /><text x="62" y="13" textAnchor="middle" fontSize="8" fill="#EDBE6E">MISSING</text><text x="62" y="25" textAnchor="middle" fontSize="8" fill="#F3D197">{short(g.collect!, 26)}</text><title>{g.collect}</title></g></g>; })}
        <g><circle cx={cx0} cy={cy0} r="34" fill="#0B1118" stroke="#E6A23C" strokeWidth="2" /><text x={cx0} y={cy0 - 2} textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff">{h.id}</text><text x={cx0} y={cy0 + 13} textAnchor="middle" fontSize="9" fill="#A9BACB">{pct(h.score)} sim.</text></g>
        {nodes.map((e) => { const p = P.get(e.id)!, r = roleOf(e.id); return (
          <g key={e.id} transform={`translate(${p.x - 58},${p.y - 20})`} className="cursor-pointer focus:outline-none" tabIndex={0} role="link" aria-label={`${e.name}: ${ROLE_WORD[r]} ${h.id}. Open in Evidence Explorer`} onClick={() => go('evidence', e.id)} onKeyDown={(k) => { if (k.key === 'Enter') go('evidence', e.id); }}>
            <rect width="116" height="40" rx="10" fill="#101720" stroke={ROLE_COLOR[r]} strokeWidth="2" className="transition-all duration-500 motion-reduce:transition-none" />
            <text x="58" y="16" textAnchor="middle" fontSize="9.5" fill="#fff">{short(e.name)}</text><text x="58" y="30" textAnchor="middle" fontSize="8" fill={ROLE_COLOR[r]}>{SOURCE_LABEL[e.sourceKind].split(' ')[0]} · {ROLE_WORD[r]}</text>
            <title>{e.name} ({e.sourceName}) {ROLE_WORD[r]} {h.id}</title></g>); })}
      </svg>
      <p className="mt-1 text-[11px] text-slate-500">Lines from {h.id} show how each file bears on it. Dashed red links between files are contradictions; faint green links are agreements. Amber boxes are evidence this explanation would need but that was not supplied.</p>
    </>
  );
}

/* ---------------- timeline ---------------- */
function HypTimeline({ h, c, ev, tz }: { h: WIHypothesis; c: Cluster; ev: EvidenceItem[]; tz: 'utc' | 'local' }) {
  const [pick, setPick] = useState<string | null>(null);
  const recs = c.records.filter((r) => r.claim !== 'log_integrity_event');
  const lo = Math.min(c.start, ...h.inferred.map((x) => x.ts)), hi = Math.max(c.end, ...h.inferred.map((x) => x.ts)), span = Math.max(1, hi - lo);
  const lanes = [...c.sourceIds, 'inferred'];
  const X = (t: number) => 90 + ((t - lo) / span) * 520, Y = (lane: string) => 30 + lanes.indexOf(lane) * 44;
  const items = [...recs.map((r) => ({ key: r.key, ts: r.ts, lane: r.evidenceId, inferred: false, text: `${r.sourceName}: ${r.label}`, role: roleOfRecord(h, r.eventId, r.evidenceId) })),
    ...h.inferred.map((s, i) => ({ key: `inf${i}`, ts: s.ts, lane: 'inferred', inferred: true, text: s.text, role: 'neutral' as Role }))].sort((a, b) => a.ts - b.ts);
  const sel = items.find((i) => i.key === pick);
  return (
    <>
      <svg viewBox={`0 0 640 ${30 + lanes.length * 44}`} role="img" aria-label={`Timeline of ${items.length} entries under ${h.id}`} className="h-auto w-full">
        {lanes.map((l) => <g key={l}><line x1="90" x2="620" y1={Y(l)} y2={Y(l)} stroke="rgba(255,255,255,.08)" /><text x="4" y={Y(l) + 3} fontSize="9" fill={l === 'inferred' ? '#A9BACB' : '#94A3B8'}>{l === 'inferred' ? `Inferred (${h.id})` : (ev.find((e) => e.id === l)?.sourceName.split(' · ')[0] ?? l).slice(0, 18)}</text></g>)}
        {items.map((i) => { const x = X(i.ts), y = Y(i.lane), col = i.inferred ? '#7C94AF' : ROLE_COLOR[i.role]; return (
          <g key={i.key} tabIndex={0} role="button" aria-label={`${i.inferred ? 'Inferred' : 'Observed'} ${fmtTime(i.ts, tz, true)} ${i.text}, ${i.role}`} onClick={() => setPick(i.key)} onKeyDown={(k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); setPick(i.key); } }} className="cursor-pointer focus:outline-none">
            {i.inferred ? <rect x={x - 6} y={y - 6} width="12" height="12" transform={`rotate(45 ${x} ${y})`} fill={col} fillOpacity=".5" stroke={col} className="transition-all duration-500 motion-reduce:transition-none" /> : <circle cx={x} cy={y} r={pick === i.key ? 8 : 6} fill={col} stroke="#0B1118" strokeWidth="2" className="transition-all duration-500 motion-reduce:transition-none" />}
            <title>{fmtTime(i.ts, tz, true)} · {i.text}</title></g>); })}
      </svg>
      <ol className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1 text-xs" aria-label="Timeline entries">
        {items.map((i) => (
          <li key={i.key}><button type="button" onClick={() => setPick(i.key)} className={cx('flex w-full items-start gap-2 rounded-md px-2 py-1 text-left hover:bg-white/5', pick === i.key && 'bg-white/10')}>
            <span className="mt-0.5"><TLGlyph type={i.inferred ? 'inferred' : 'observed'} size={13} /></span>
            <span className="min-w-0 flex-1"><span className="font-mono text-[10px] text-slate-500">{fmtTime(i.ts, tz, true)} · {i.inferred ? 'INFERRED' : 'OBSERVED'}{!i.inferred && i.role !== 'neutral' && ` · ${ROLE_WORD[i.role]} ${h.id}`}</span><span className="block text-slate-200">{i.text}</span></span></button></li>))}
      </ol>
      {sel && <p className="mt-2 rounded-lg border border-white/10 bg-white/[0.03] p-2 text-[11px] text-slate-300" role="status">{sel.inferred ? h.inferred.find((s) => s.text === sel.text)?.basis : `Recorded in a source log. Bears on ${h.id} as: ${ROLE_WORD[sel.role]}.`}</p>}
    </>
  );
}

/* ---------------- replay (kept from Part 2) ---------------- */
function Replay({ c, ev, h, tz }: { c: Cluster; ev: EvidenceItem[]; h: WIHypothesis | null; tz: 'utc' | 'local' }) {
  const [t, setT] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const lo = Math.min(...c.records.map((r) => r.ts)), hi = Math.max(...c.records.map((r) => r.ts));
  const now = t ?? hi;
  useEffect(() => {
    if (!playing) return;
    const iv = setInterval(() => setT((p) => { const n = (p ?? lo) + Math.max(250, (hi - lo) / 80); if (n >= hi) { setPlaying(false); return hi; } return n; }), 60);
    return () => clearInterval(iv);
  }, [playing, lo, hi]);
  const stateAt = (id: string): SourceRecord | undefined => c.records.filter((r) => r.evidenceId === id && r.ts <= now).sort((a, b) => b.ts - a.ts)[0];
  return (
    <Panel title="Replay" eyebrow="Source state over time"
      actions={<><Btn size="sm" onClick={() => { if (!playing && (t === null || t >= hi)) setT(lo); setPlaying(!playing); }}>{playing ? <><Pause size={14} />Pause</> : <><Play size={14} />Play</>}</Btn>
        <Btn size="sm" onClick={() => { setPlaying(false); setT(lo); }}><RotateCcw size={14} />Start</Btn></>}>
      <input type="range" min={lo} max={hi} step={Math.max(1, Math.round((hi - lo) / 400))} value={now} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} aria-label="Replay position" className="w-full accent-cyan-400" />
      <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500"><span>{fmtTime(lo, tz, true)}</span><span className="text-white">{fmtTime(now, tz, true)}</span><span>{fmtTime(hi, tz, true)}</span></div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {c.sourceIds.map((id) => {
          const e = ev.find((x) => x.id === id)!, r = stateAt(id);
          const role = r && h ? roleOfRecord(h, r.eventId, r.evidenceId) : 'neutral';
          return (
            <li key={id} className="rounded-xl border border-white/10 p-3">
              <div className="flex items-center gap-2 text-xs text-slate-400"><SourceIcon kind={e.sourceKind} size={14} />{e.sourceName.split(' · ')[0]}</div>
              <p className={cx('mt-2 font-mono text-sm font-semibold', r ? 'text-white' : 'text-slate-600')}>{r ? r.label : 'no record yet'}</p>
              {r && <p className="mt-1 font-mono text-[11px] text-slate-500">{fmtTime(r.ts, tz, true)}</p>}
              {r && h && <Badge className="mt-2" tone={role === 'supports' ? 'emerald' : role === 'contradicts' ? 'rose' : role === 'mixed' ? 'amber' : 'slate'}>{role} {h.id}</Badge>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
