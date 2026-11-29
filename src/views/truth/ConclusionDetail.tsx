import { AlertTriangle, ExternalLink, X } from 'lucide-react';
import { Badge, Mono, Panel, cx } from '../../components/dash/kit';
import { fmtDateTime } from '../../lib/forensics/format';
import { go } from '../../hooks/useWorkspaceRoute';
import { categoryWithout, independenceKey, type Group, type MatrixRow, type TruthReport } from '../../lib/forensics/truth';
import { isUsable } from '../../lib/forensics/truth';
import { BasisTag, CatBadge, KIND_LABEL, SectionLabel, TrustBadge } from './shared';

/** Everything behind one conclusion: what supports it, what challenges it, what it depends on, and what limits it. */
export function ConclusionDetail({ report, row, tz, onClose, onPickEvidence }: { report: TruthReport; row: MatrixRow | null; tz: 'utc' | 'local'; onClose: () => void; onPickEvidence: (id: string) => void }) {
  if (!row) return (
    <Panel eyebrow="Conclusion" title="Select a conclusion" className="xl:sticky xl:top-4">
      <p className="text-sm text-slate-400">Choose any item in the Truth Matrix to see the evidence that supports it, what contradicts it, which files it depends on, and what limits it.</p>
      <p className="mt-3 text-xs text-slate-500">Nothing here is asserted without a citation. Where the evidence runs out, the conclusion is shown as UNKNOWN.</p>
    </Panel>
  );
  const { conclusion: c, evaluation: ev } = row;
  const evById = new Map(report.evidence.map((e) => [e.id, e]));
  const indep = independenceKey(report.evidence);
  const events = new Map(report.evidence.flatMap((e) => e.events.map((x) => [x.id, x] as const)));
  const deps = [...new Set([...c.support, ...c.challenges].flatMap((g) => g.evidenceIds))];
  const issues = report.temporal.issues.filter((i) => c.issueIds.includes(i.id));
  const hyps = c.clusterSubject ? report.hypotheses.filter((h) => h.subject === c.clusterSubject).sort((a, b) => b.scoreBefore - a.scoreBefore).slice(0, 2) : [];

  const GroupView = ({ g, held }: { g: Group; held: boolean }) => (
    <li className={cx('rounded border border-white/10 p-2.5', !held && 'border-dashed opacity-60')}>
      <p className="flex flex-wrap items-center gap-2 text-xs text-slate-200">{g.label}{g.strength === 'absence' && <Badge>absence of record</Badge>}{g.mode === 'joint' && <Badge>needs both</Badge>}{!held && <Badge tone="rose">excluded</Badge>}</p>
      <ul className="mt-1.5 space-y-1.5">
        {g.eventIds.slice(0, 3).map((id) => { const e = events.get(id); return e && (
          <li key={id}><button type="button" onClick={() => go('evidence', e.evidenceId, e.id)} className="group block w-full rounded bg-black/20 p-2 text-left hover:bg-black/40">
            <span className="flex items-center justify-between gap-2"><Mono className="text-slate-500">{evById.get(e.evidenceId)?.name} · line {e.line}</Mono><ExternalLink size={11} className="shrink-0 text-slate-600 group-hover:text-cyan-echo" aria-hidden /></span>
            <span className="mt-0.5 block break-all font-mono text-[11px] text-slate-300">{e.raw.length > 160 ? e.raw.slice(0, 160) + '…' : e.raw}</span>
            <span className="mt-0.5 block font-mono text-[10px] text-slate-500">{fmtDateTime(e.ts, tz, true)}</span>
          </button></li>); })}
        {g.eventIds.length === 0 && g.evidenceIds.length > 0 && <li className="text-[11px] text-slate-500">Cited at file level: {g.evidenceIds.map((id) => evById.get(id)?.name).join(', ')}</li>}
        {g.evidenceIds.length === 0 && <li className="text-[11px] text-slate-500">A direct measurement made by ECHOSHIFT (not dependent on any file's trust status).</li>}
      </ul>
    </li>
  );

  return (
    <Panel eyebrow={KIND_LABEL[c.kind]} title={<span className="block text-[14px] leading-snug">{c.statement}</span>} className="xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto"
      actions={<button type="button" onClick={onClose} aria-label="Close detail" className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"><X size={16} /></button>}>
      <div className="mb-4 flex flex-wrap items-center gap-2"><CatBadge c={ev.category} /><BasisTag b={c.basis} />{row.impact.effect === 'changed' && <Badge tone="amber">was {row.impact.from}</Badge>}{c.independentOfMarks && <Badge tone="emerald">independent of trust marks</Badge>}</div>
      {c.question && <p className="mb-4 text-xs italic text-slate-400">Question: {c.question}</p>}

      <div className="space-y-5">
        <section><SectionLabel>Supporting evidence ({ev.holdS.length}/{c.support.length} intact)</SectionLabel>
          {c.support.length ? <ul className="space-y-2">{c.support.map((g) => <GroupView key={g.id} g={g} held={ev.holdS.includes(g)} />)}</ul> : <p className="text-xs text-slate-500">No evidence supports this statement.</p>}
        </section>
        <section><SectionLabel>Contradicting evidence ({ev.holdC.length}/{c.challenges.length} intact)</SectionLabel>
          {c.challenges.length ? <ul className="space-y-2">{c.challenges.map((g) => <GroupView key={g.id} g={g} held={ev.holdC.includes(g)} />)}</ul> : <p className="text-xs text-slate-500">No evidence challenges this statement.</p>}
        </section>
        <section><SectionLabel>Depends on</SectionLabel>
          {deps.length ? (
            <ul className="space-y-1.5">{deps.map((id) => { const e = evById.get(id)!, t = report.trust[id], without = categoryWithout(c, report.trust, indep, id); return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/10 px-2.5 py-1.5">
                <button type="button" onClick={() => onPickEvidence(id)} className="min-w-0 truncate text-left text-xs text-cyan-echo hover:underline" title="Open in the contamination graph">{e.name}</button>
                <span className="flex items-center gap-2"><TrustBadge s={t.status} />{isUsable(t.status) && <span className="font-mono text-[10px] text-slate-500" title="Category if this file alone were marked compromised">if lost → <span className={without === ev.category ? 'text-slate-300' : 'text-amber-300'}>{without}</span></span>}</span>
              </li>); })}</ul>
          ) : <p className="text-xs text-slate-500">Depends on no evidence file.</p>}
        </section>
        <section><SectionLabel>Limitations</SectionLabel>
          {row.limitations.length ? <ul className="space-y-1.5">{row.limitations.map((l, i) => <li key={i} className="flex gap-2 text-xs leading-relaxed text-slate-300"><AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-400" aria-hidden />{l}</li>)}</ul> : <p className="text-xs text-slate-500">No additional limitations recorded.</p>}
        </section>
        {issues.length > 0 && <section><SectionLabel>Timing issues touching these records</SectionLabel><ul className="space-y-1.5">{issues.map((i) => <li key={i.id} className="text-xs text-slate-300"><span className="font-mono text-[10px] uppercase text-amber-300">{i.kind}</span> {i.title}</li>)}</ul></section>}
        {hyps.length > 0 && <section><SectionLabel right={<BasisTag b="simulated" />}>Related what-if explanations</SectionLabel><ul className="space-y-1.5">{hyps.map((h) => <li key={h.id} className="text-xs text-slate-300"><span className="font-mono text-slate-500">{h.id}</span> {h.title} <span className="font-mono text-slate-500">· simulated score {Math.round(h.scoreBefore * 100)}%</span></li>)}</ul><p className="mt-1.5 text-[11px] text-slate-500">Scores rank explanations against each other. They are not probabilities.</p></section>}
      </div>
    </Panel>
  );
}
