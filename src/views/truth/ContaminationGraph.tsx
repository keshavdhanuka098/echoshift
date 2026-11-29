import { Background, BackgroundVariant, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ArrowRight, FileText, RotateCcw, ShieldCheck } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import { Badge, Btn, EmptyState, Mono, Panel, Textarea, cx } from '../../components/dash/kit';
import { pct } from '../../lib/forensics/format';
import { CATEGORIES, TRUST_HELP, TRUST_LABEL, TRUST_ORDER, independenceKey, isUsable, propagate, type Category, type MatrixRow, type TrustStatus, type TruthReport } from '../../lib/forensics/truth';
import { clearTrustMarks, setTrustMark } from '../../store/workspace';
import { CAT_STYLE, CatBadge, SectionLabel, TRUST_HEX, TrustBadge } from './shared';

const MAX_CONCLUSIONS = 34;
interface EData extends Record<string, unknown> { id: string; name: string; sub: string; status: TrustStatus; auto: boolean; depends: number; selected: boolean; dim: boolean }
interface CData extends Record<string, unknown> { row: MatrixRow; selected: boolean; dim: boolean }
type EN = Node<EData, 'evidence'>; type CN = Node<CData, 'conclusion'>;

const EvidenceNode = memo(function EvidenceNode({ data }: NodeProps<EN>) {
  const dead = !isUsable(data.status);
  return (
    <div className={cx('w-[232px] rounded border bg-[#101720] px-3 py-2.5 transition-[opacity,border-color] duration-150', data.dim && 'opacity-30', data.selected && 'ring-2 ring-white/80')} style={{ borderColor: TRUST_HEX[data.status], borderStyle: data.status === 'unverified' ? 'dashed' : 'solid', borderLeftWidth: 3 }} data-testid={`ev-node-${data.id}`}>
      <div className="flex items-center gap-2"><FileText size={14} className="shrink-0 text-slate-400" aria-hidden /><p className={cx('truncate text-[13px] font-medium', dead ? 'text-slate-500 line-through' : 'text-white')} title={data.name}>{data.name}</p></div>
      <p className="mt-0.5 truncate font-mono text-[10px] uppercase tracking-wider text-slate-500">{data.sub}</p>
      <div className="mt-1.5 flex items-center justify-between gap-2"><span className="font-mono text-[10px] font-semibold uppercase" style={{ color: TRUST_HEX[data.status] }}>{TRUST_LABEL[data.status]}{data.auto ? ' · auto' : ''}</span><span className="font-mono text-[10px] text-slate-500">{data.depends} depend</span></div>
      <Handle type="source" position={Position.Right} className="!h-1.5 !w-1.5 !border-0 !bg-slate-500" />
    </div>
  );
});
const ConclusionNode = memo(function ConclusionNode({ data }: NodeProps<CN>) {
  const { row, selected, dim } = data, st = CAT_STYLE[row.evaluation.category], changed = row.impact.effect === 'changed', kept = row.impact.effect === 'preserved';
  return (
    <div className={cx('w-[320px] rounded border bg-[#101720] px-3 py-2 transition-[opacity,border-color] duration-150', st.border, dim && 'opacity-30', selected && 'ring-2 ring-white/80')} style={changed ? { boxShadow: '0 0 0 1px #E6A23C' } : undefined} data-testid={`c-node-${row.conclusion.id}`} data-category={row.evaluation.category} data-effect={row.impact.effect}>
      <Handle type="target" position={Position.Left} className="!h-1.5 !w-1.5 !border-0 !bg-slate-500" />
      <p className={cx('flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider', st.text)}>{st.icon}{row.evaluation.category}
        {changed && <span className="inline-flex items-center gap-1 text-amber-300"><span className="text-slate-500">was {row.impact.from}</span><ArrowRight size={9} aria-hidden /></span>}
        {kept && <span className="inline-flex items-center gap-1 text-emerald-300"><ShieldCheck size={11} aria-hidden />preserved</span>}</p>
      <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-slate-200">{row.conclusion.statement}</p>
    </div>
  );
});
const nodeTypes = { evidence: EvidenceNode, conclusion: ConclusionNode };

export function ContaminationGraph({ report, invId, selectedId, onSelect, evId, onEv }: { report: TruthReport; invId: string; selectedId: string | null; onSelect: (id: string) => void; evId: string | null; onEv: (id: string | null) => void }) {
  const indep = useMemo(() => independenceKey(report.evidence), [report.evidence]);
  const rows = useMemo(() => {
    const all = CATEGORIES.flatMap((k) => report.matrix[k]).filter((r) => !r.conclusion.independentOfMarks && r.conclusion.evidenceIds.length > 0 && (r.conclusion.kind !== 'blind-spot' || r.impact.effect !== 'unaffected'));
    return all.sort((a, b) => (b.impact.effect === 'changed' ? 2 : b.impact.effect === 'preserved' ? 1 : 0) - (a.impact.effect === 'changed' ? 2 : a.impact.effect === 'preserved' ? 1 : 0) || b.conclusion.importance - a.conclusion.importance).slice(0, MAX_CONCLUSIONS);
  }, [report]);

  const { nodes, edges } = useMemo(() => {
    const ev = report.evidence, EY = 112, CY = 84;
    const evY = new Map(ev.map((e, i) => [e.id, (i - (ev.length - 1) / 2) * EY]));
    const bary = (r: MatrixRow) => { const ids = r.conclusion.evidenceIds; return ids.length ? ids.reduce((s, id) => s + (evY.get(id) ?? 0), 0) / ids.length : 0; };
    const ordered = [...rows].sort((a, b) => bary(a) - bary(b));
    const related = new Set(evId ? rows.filter((r) => r.conclusion.evidenceIds.includes(evId)).map((r) => r.conclusion.id) : []);
    const neighbours = new Set(rows.filter((r) => related.has(r.conclusion.id)).flatMap((r) => r.conclusion.evidenceIds));
    const nodes: (EN | CN)[] = [
      ...ev.map((e): EN => ({ id: `e:${e.id}`, type: 'evidence', position: { x: 0, y: evY.get(e.id)! }, draggable: false, data: { id: e.id, name: e.name, sub: e.sourceName, status: report.trust[e.id].status, auto: report.trust[e.id].origin === 'auto', depends: report.radius[e.id]?.depends ?? 0, selected: evId === e.id, dim: !!evId && evId !== e.id && !neighbours.has(e.id) } })),
      ...ordered.map((r, i): CN => ({ id: `c:${r.conclusion.id}`, type: 'conclusion', position: { x: 470, y: (i - (ordered.length - 1) / 2) * CY }, draggable: false, data: { row: r, selected: selectedId === r.conclusion.id, dim: !!evId && !related.has(r.conclusion.id) } })),
    ];
    const edges: Edge[] = [];
    for (const r of rows) {
      const c = r.conclusion, hold = new Set([...r.evaluation.holdS, ...r.evaluation.holdC].map((g) => g.id));
      // one edge per (evidence, role); it is "alive" if any group that uses that evidence is still intact
      const live = new Map<string, boolean>();
      for (const [role, groups] of [['supports', c.support], ['challenges', c.challenges]] as const) for (const g of groups) for (const id of g.evidenceIds) {
        const key = `${id}|${role}`; live.set(key, (live.get(key) ?? false) || hold.has(g.id));
      }
      for (const [key, alive] of live) {
        const [id, role] = key.split('|'), hot = evId === id, dim = !!evId && !hot;
        const color = !alive ? '#4B5968' : hot ? '#E6A23C' : role === 'challenges' ? '#E05252' : '#7C94AF';
        edges.push({ id: `x:${c.id}:${key}`, source: `e:${id}`, target: `c:${c.id}`,
          style: { stroke: color, strokeWidth: hot ? 2.4 : 1.4, strokeDasharray: !alive ? '2 5' : role === 'challenges' ? '6 4' : undefined, opacity: dim ? 0.08 : alive ? 0.9 : 0.5 },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 11, height: 11 } });
      }
    }
    return { nodes, edges };
  }, [report, rows, evId, selectedId]);

  const [note, setNote] = useState('');
  const sel = report.evidence.find((e) => e.id === evId) ?? null;
  useEffect(() => { setNote(sel ? report.trust[sel.id]?.note ?? '' : ''); }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useMemo(() => {
    if (!sel) return null;
    const out: Partial<Record<TrustStatus, ReturnType<typeof propagate>['summary']>> = {};
    for (const s of TRUST_ORDER) out[s] = propagate(report.conclusions, report.trust, { ...report.trust, [sel.id]: { status: s, origin: 'analyst', reason: 'preview' } }, indep).summary;
    return out;
  }, [sel, report, indep]);

  const s = report.propagation.summary;
  const changed = CATEGORIES.flatMap((k) => report.matrix[k]).filter((r) => r.impact.effect === 'changed');
  const preserved = CATEGORIES.flatMap((k) => report.matrix[k]).filter((r) => r.impact.effect === 'preserved');
  const hypLost = report.hypotheses.filter((h) => h.lostSupport.length || h.untestable || (h.scoreAfter !== null && Math.abs(h.scoreAfter - h.scoreBefore) >= 0.01));
  const radiusOrder = [...report.evidence].sort((a, b) => (report.radius[b.id]?.depends ?? 0) - (report.radius[a.id]?.depends ?? 0));

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="glass relative h-[640px] overflow-hidden rounded" data-testid="contamination-canvas">
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex gap-3 rounded border border-white/10 bg-ink/90 px-3 py-2 font-mono text-[10px] text-slate-400">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-6 bg-[#7C94AF]" />supports</span>
          <span className="flex items-center gap-1.5"><span className="w-6 border-t-2 border-dashed border-rose-500" />challenges</span>
          <span className="flex items-center gap-1.5"><span className="w-6 border-t-2 border-dotted border-slate-500" />excluded</span>
        </div>
        <ReactFlow<EN | CN> nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.12 }} minZoom={0.2} maxZoom={1.6} proOptions={{ hideAttribution: true }}
          nodesConnectable={false} nodesDraggable={false} elementsSelectable aria-label="Evidence dependency graph"
          onNodeClick={(_, n) => { if (n.type === 'evidence') onEv((n.data as EData).id === evId ? null : (n.data as EData).id); else onSelect((n.data as CData).row.conclusion.id); }} onPaneClick={() => onEv(null)}>
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="rgba(255,255,255,.07)" /><Controls showInteractive={false} />
        </ReactFlow>
        {rows.length >= MAX_CONCLUSIONS && <p className="absolute bottom-2 left-3 z-10 font-mono text-[10px] text-amber-300">Graph shows the {MAX_CONCLUSIONS} most significant conclusions. All are listed in the matrix.</p>}
      </div>

      <div className="space-y-4">
        <Panel eyebrow="Contamination control" title={sel ? sel.name : 'Select an evidence file'} pad>
          {!sel ? (
            <div className="space-y-3 text-sm text-slate-400">
              <p>Click an evidence file in the graph. Mark it unverified, modified or compromised and every dependent conclusion is re-evaluated immediately. Independent evidence keeps its conclusions standing.</p>
              <SectionLabel>Single points of failure</SectionLabel>
              <ul className="space-y-1">{radiusOrder.map((e) => <li key={e.id}><button type="button" onClick={() => onEv(e.id)} className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-white/5"><span className="truncate text-slate-200">{e.name}</span><span className="shrink-0 font-mono text-[10px] text-slate-500">{report.radius[e.id]?.depends ?? 0} depend · {report.radius[e.id]?.wouldLoseSupport ?? 0} would become unknown</span></button></li>)}</ul>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2"><TrustBadge s={report.trust[sel.id].status} /><Mono className="text-slate-500">{report.trust[sel.id].reason}</Mono></div>
              <div role="radiogroup" aria-label="Trust status" className="grid grid-cols-2 gap-2">
                {TRUST_ORDER.map((st) => {
                  const active = report.trust[sel.id].status === st, p = preview?.[st];
                  return (
                    <button key={st} type="button" role="radio" aria-checked={active} onClick={() => setTrustMark(invId, sel.id, st, note)} title={TRUST_HELP[st]} data-testid={`mark-${st}`}
                      className={cx('rounded border px-2.5 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70', active ? 'bg-white/[0.07]' : 'hover:bg-white/5')} style={{ borderColor: active ? TRUST_HEX[st] : 'rgba(255,255,255,.12)' }}>
                      <span className="block text-xs font-medium" style={{ color: TRUST_HEX[st] }}>{TRUST_LABEL[st]}{active ? ' ✓' : ''}</span>
                      <span className="mt-0.5 block font-mono text-[10px] leading-snug text-slate-500">{active ? 'current' : p ? (p.changed ? `${p.lostSupport} unknown · ${p.downgraded} downgraded · ${p.challengeRemoved} unconflicted · ${p.preserved} preserved` : 'no conclusion changes') : ''}</span>
                    </button>
                  );
                })}
              </div>
              <Textarea label="Analyst note (kept with the mark and in chain of custody)" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (report.trust[sel.id].origin === 'analyst') setTrustMark(invId, sel.id, report.trust[sel.id].status, note); }} placeholder="Why is this file in doubt?" />
              <p className="text-[11px] leading-relaxed text-slate-500">{TRUST_HELP[report.trust[sel.id].status]} The file itself is never altered; the mark is a separate record of your decision.</p>
            </div>
          )}
        </Panel>

        <Panel eyebrow="Impact" title="What the marks changed" actions={report.analystMarks > 0 ? <Btn size="sm" onClick={() => clearTrustMarks(invId)}><RotateCcw size={13} />Clear marks</Btn> : undefined}>
          {report.analystMarks === 0 && s.changed === 0 ? <p className="text-sm text-slate-400">No analyst marks yet. Every conclusion is evaluated with default trust (hash-verified or recorded files are trusted; files that fail their reference hash are unverified).</p> : (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-2 text-center" data-testid="impact-summary">
                {[['lose support', s.lostSupport, 'text-amber-300'], ['downgraded', s.downgraded, 'text-slate-200'], ['conflict cleared', s.challengeRemoved, 'text-slate-200'], ['preserved', s.preserved, 'text-emerald-300']].map(([l, n, t]) => (
                  <div key={l as string} className="rounded border border-white/10 py-2"><dd className={cx('font-mono text-xl font-semibold', t as string)}>{n}</dd><dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{l}</dt></div>))}
              </dl>
              {changed.length > 0 && <div><SectionLabel>Affected conclusions</SectionLabel><ul className="space-y-1">{changed.slice(0, 10).map((r) => <li key={r.conclusion.id}><button type="button" onClick={() => onSelect(r.conclusion.id)} className="block w-full rounded px-2 py-1.5 text-left hover:bg-white/5"><span className="line-clamp-2 text-xs text-slate-200">{r.conclusion.statement}</span><span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-slate-500">{r.impact.from}<ArrowRight size={9} aria-hidden /><CatBadge c={r.impact.to as Category} /></span></button></li>)}</ul></div>}
              {preserved.length > 0 && <div><SectionLabel>Preserved by independent evidence</SectionLabel><ul className="space-y-1">{preserved.slice(0, 6).map((r) => <li key={r.conclusion.id}><button type="button" onClick={() => onSelect(r.conclusion.id)} className="block w-full rounded px-2 py-1.5 text-left hover:bg-white/5"><span className="line-clamp-2 text-xs text-slate-200">{r.conclusion.statement}</span><span className="font-mono text-[10px] text-emerald-300">still {r.evaluation.category.toLowerCase()} · held by {r.impact.preservedBy.map((id) => report.evidence.find((e) => e.id === id)?.name).filter(Boolean).join(', ') || 'independent evidence'}</span></button></li>)}</ul></div>}
              {report.excluded.length > 0 && <div>
                <SectionLabel right={<Badge tone="amber">simulated</Badge>}>Hypotheses recalculated</SectionLabel>
                {hypLost.length === 0 ? <p className="text-xs text-slate-500">No what-if hypothesis changed.</p> : <ul className="space-y-2">{hypLost.slice(0, 8).map((h) => (
                  <li key={h.subject + h.id} className="rounded border border-white/10 p-2 text-xs"><p className="text-slate-200"><span className="font-mono text-slate-500">{h.subject} · {h.id}</span> {h.title}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">{h.untestable ? 'no longer testable: cluster lost its cross-source evidence' : `score ${pct(h.scoreBefore)} → ${h.scoreAfter === null ? '—' : pct(h.scoreAfter)} · supporting ${h.supportBefore} → ${h.supportAfter ?? 0}`}</p>
                    {h.lostSupport.map((l, i) => <p key={i} className="mt-0.5 text-[11px] text-amber-300">Lost support: {l.text} <span className="text-slate-500">({l.evidenceNames.join(', ')})</span></p>)}</li>))}</ul>}
                <p className="mt-2 text-[11px] text-slate-500">Scores are simulated relative scores, not probabilities. Findings below were recomputed by re-running the consistency and what-if engines on the remaining usable evidence.</p>
                <ul className="mt-2 space-y-1">{report.recalc.map((c) => <li key={c.subject} className="font-mono text-[10px] text-slate-400">{c.subject}: {c.before.verdict} ({c.before.contradictions} conflicts) → {c.after ? `${c.after.verdict} (${c.after.contradictions} conflicts)` : 'not cross-checkable'}</li>)}</ul>
              </div>}
            </div>
          )}
        </Panel>
      </div>
      {rows.length === 0 && <div className="xl:col-span-2"><EmptyState icon={<FileText size={22} />} title="No dependency relationships" body="The evidence has no conclusions that depend on specific files yet." /></div>}
    </div>
  );
}
