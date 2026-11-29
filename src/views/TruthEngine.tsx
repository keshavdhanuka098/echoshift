import { AlertTriangle, Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Btn, EmptyState, ErrorState, PageHeader, Panel, cx } from '../components/dash/kit';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { buildTruthReport, CATEGORIES, isUsable, type Category, type MatrixRow, type TruthReport } from '../lib/forensics/truth';
import { rerunAnalysis } from '../store/workspace';
import { NoCase, NoEvidence, useCase } from './common';
import { BlindSpotsPanel } from './truth/BlindSpotsPanel';
import { ConclusionDetail } from './truth/ConclusionDetail';
import { ContaminationGraph } from './truth/ContaminationGraph';
import { CAT_STYLE, SectionLabel, TrustBadge } from './truth/shared';
import { TemporalPanel } from './truth/TemporalPanel';
import { TruthMatrix } from './truth/TruthMatrix';

const TABS = [['contamination', 'Evidence contamination'], ['timeline', 'Temporal reconstruction'], ['blindspots', 'Blind spots']] as const;
type Tab = (typeof TABS)[number][0];

/**
 * Forensic Truth Engine. One engine, one result: the Truth Matrix is the centre, and the three analyses (temporal
 * reconstruction, evidence contamination, blind spots) feed it and are driven from it.
 * Route: #/investigate/truth/<tab>/<conclusionId>
 */
export default function TruthEngine({ route }: { route: WRoute }) {
  const { s, inv, ev } = useCase();
  const marks = (inv && s.trust[inv.id]) || {};
  const assumptions = (inv && s.assumptions[inv.id]) || {};
  const result = useMemo<{ report: TruthReport } | { error: string }>(() => {
    if (!inv || !ev.length) return { error: '' };
    try { return { report: buildTruthReport(ev, marks, assumptions) }; } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [inv, ev, marks, assumptions, s.rerun]);
  const tab: Tab = (TABS.find((t) => t[0] === route.p1)?.[0]) ?? 'contamination';
  const [selId, setSelId] = useState<string | null>(route.p2 ?? null);
  const [evId, setEvId] = useState<string | null>(null);
  const [openCat, setOpenCat] = useState<{ cat: Category; n: number } | null>(null);

  if (!inv) return <NoCase />;
  if (!ev.length) return <><PageHeader title="Forensic Truth Engine" /><NoEvidence what="The Truth Engine" /></>;
  if ('error' in result) return <><PageHeader title="Forensic Truth Engine" /><ErrorState title="The Truth Engine could not analyse this evidence" detail={result.error} onRetry={rerunAnalysis} /></>;
  const { report } = result;
  if (report.temporal.events.length === 0) return <><PageHeader title="Forensic Truth Engine" /><EmptyState icon={<Scale size={22} />} title="No timestamped events" body="None of the evidence contains lines with a recognisable timestamp, so there is nothing to reconstruct. Check the files in Evidence Explorer." action={<Btn variant="primary" onClick={() => go('evidence')}>Review evidence</Btn>} /></>;

  const row = CATEGORIES.flatMap((k) => report.matrix[k]).find((r) => r.conclusion.id === selId) ?? null;
  const setTab = (t: Tab) => go('truth', t, selId ?? undefined);
  const pickEvidence = (id: string) => { setEvId(id); go('truth', 'contamination', selId ?? undefined); };
  const marked = report.analystMarks > 0;
  const total = Object.values(report.counts).reduce((a, b) => a + b, 0);
  const sig = (rows: MatrixRow[]) => rows.filter((r) => !['record', 'blind-spot'].includes(r.conclusion.kind));
  const unreliable = CATEGORIES.flatMap((k) => report.matrix[k]).filter((r) => [...r.conclusion.support, ...r.conclusion.challenges].some((g) => g.evidenceIds.some((id) => report.trust[id].status !== 'trusted')));
  const shows = sig([...report.matrix.CORROBORATED, ...report.matrix.OBSERVED]), unk = [...sig(report.matrix.UNKNOWN), ...report.matrix.UNKNOWN.filter((r) => r.conclusion.kind === 'blind-spot')];
  const readout: { title: string; items: MatrixRow[]; more: number; empty: string }[] = [
    { title: 'Shown by the evidence', items: shows.slice(0, 2), more: Math.max(0, report.counts.CORROBORATED + report.counts.OBSERVED - 2), empty: 'Nothing is directly supported yet.' },
    { title: 'Contradicted', items: report.matrix.CONTRADICTED.slice(0, 2), more: Math.max(0, report.counts.CONTRADICTED - 2), empty: 'No live conflicts between usable sources.' },
    { title: 'Resting on unreliable records', items: unreliable.slice(0, 2), more: Math.max(0, unreliable.length - 2), empty: 'No conclusion rests on a file flagged unverified, modified or compromised.' },
    { title: 'Unknown', items: unk.slice(0, 2), more: Math.max(0, report.counts.UNKNOWN - 2), empty: 'Nothing is currently unknown.' },
  ];

  return (
    <>
      <PageHeader title="Forensic Truth Engine" sub="Reconstruct the truth. Expose uncertainty. Trace every conclusion. Each conclusion is tied to the evidence behind it, and re-evaluated when that evidence is doubted."
        actions={marked ? <Btn size="sm" onClick={() => go('truth', 'contamination')} title="Trust marks are applied to every number on this page">{report.analystMarks} trust mark{report.analystMarks === 1 ? '' : 's'} applied</Btn> : undefined} />

      <section aria-label="Summary" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {CATEGORIES.map((k: Category) => (
          <button key={k} type="button" onClick={() => setOpenCat({ cat: k, n: Date.now() })} title={`Jump to ${k} conclusions`}
            className={cx('glass rounded px-4 py-3 text-left transition-colors hover:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70', k === 'UNKNOWN' && 'border-dashed')}>
            <span className={cx('flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em]', CAT_STYLE[k].text)}>{CAT_STYLE[k].icon}{k}</span>
            <span className="mt-1 block font-mono text-2xl font-semibold text-white">{report.counts[k]}{marked && report.counts[k] !== report.baselineCounts[k] && <span className="ml-2 text-xs font-normal text-amber-300">was {report.baselineCounts[k]}</span>}</span>
            <span className="mt-2 block h-1 rounded-sm bg-white/5"><span className={cx('block h-1 rounded-sm', CAT_STYLE[k].bar)} style={{ width: `${Math.round((report.counts[k] / Math.max(1, total)) * 100)}%` }} /></span>
          </button>))}
        <button type="button" onClick={() => setTab('blindspots')} className="glass rounded px-4 py-3 text-left transition-colors hover:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70" title="Open blind spots">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Completeness</span>
          <span className="mt-1 block font-mono text-2xl font-semibold text-white">{report.blind.completeness.answerable}<span className="text-base text-slate-500"> / {report.blind.completeness.total}</span></span>
          <span className="mt-2 flex gap-0.5" aria-hidden>{report.blind.questions.map((q) => <span key={q.id} className={cx('h-1 flex-1 rounded-sm', q.state === 'answerable' ? 'bg-amber-400' : 'bg-white/10')} />)}</span>
        </button>
      </section>

      <Panel eyebrow="Case readout" title="What the evidence supports, and what it does not" className="mb-4">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4" data-testid="readout">
          {readout.map((c) => (
            <div key={c.title}><SectionLabel>{c.title}</SectionLabel>
              {c.items.length ? <ul className="space-y-2">{c.items.map((r) => <li key={r.conclusion.id}><button type="button" onClick={() => { setSelId(r.conclusion.id); go('truth', tab, r.conclusion.id); }} className="line-clamp-3 text-left text-[13px] leading-snug text-slate-200 hover:text-cyan-echo">{r.conclusion.statement}</button></li>)}</ul> : <p className="text-xs text-slate-500">{c.empty}</p>}
              {c.more > 0 && <p className="mt-2 font-mono text-[10px] text-slate-500">+{c.more} more in the matrix</p>}</div>))}
        </div>
        <div className="mt-5 border-t border-white/[0.07] pt-4"><SectionLabel>Evidence trust (click to examine dependencies)</SectionLabel>
          <ul className="flex flex-wrap gap-2">{report.evidence.map((e) => (
            <li key={e.id}><button type="button" onClick={() => pickEvidence(e.id)} className="flex items-center gap-2 rounded border border-white/10 px-2.5 py-1.5 text-xs hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70">
              <span className={cx('text-slate-200', !isUsable(report.trust[e.id].status) && 'line-through opacity-60')}>{e.name}</span><TrustBadge s={report.trust[e.id].status} /><span className="font-mono text-[10px] text-slate-500">{report.radius[e.id]?.depends ?? 0} depend</span></button></li>))}</ul></div>
      </Panel>

      {report.blind.completeness.answerable < report.blind.completeness.total && (
        <p className="mb-4 flex items-start gap-2 text-xs text-slate-400"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" aria-hidden />
          <span>This investigation can answer <strong className="text-slate-200">{report.blind.completeness.answerable} of {report.blind.completeness.total}</strong> standard investigative questions. Conclusions that need the rest are shown as UNKNOWN rather than guessed. <button type="button" onClick={() => setTab('blindspots')} className="text-cyan-echo hover:underline">See blind spots</button></span></p>)}

      <div className="mb-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div><div className="mb-2 flex items-center gap-2"><Scale size={15} className="text-cyan-echo" aria-hidden /><h2 className="text-[15px] font-semibold text-white">Truth Matrix</h2></div>
          <TruthMatrix report={report} selectedId={row?.conclusion.id ?? null} onSelect={(id) => { setSelId(id); go('truth', tab, id); }} openCat={openCat} /></div>
        <ConclusionDetail report={report} row={row} tz={s.settings.tz} onClose={() => { setSelId(null); go('truth', tab); }} onPickEvidence={pickEvidence} />
      </div>

      <div role="tablist" aria-label="Analyses" className="mb-4 flex flex-wrap gap-1 border-b border-white/10">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`tab-${id}`}
            className={cx('-mb-px border-b-2 px-4 py-2 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70', tab === id ? 'border-cyan-echo text-white' : 'border-transparent text-slate-400 hover:text-slate-100')}>{label}</button>))}
      </div>
      <div role="tabpanel">
        {tab === 'contamination' && <ContaminationGraph report={report} invId={inv.id} selectedId={row?.conclusion.id ?? null} onSelect={(id) => { setSelId(id); go('truth', tab, id); }} evId={evId} onEv={setEvId} />}
        {tab === 'timeline' && <TemporalPanel report={report} />}
        {tab === 'blindspots' && <BlindSpotsPanel report={report} />}
      </div>
      <Panel className="mt-6" pad><p className="text-xs leading-relaxed text-slate-500">Basis tags: <strong className="text-slate-300">observed</strong> appears in an evidence file or is a direct measurement of one; <strong className="text-violet-300">inferred</strong> is derived by a stated rule and is not itself logged; <strong className="text-amber-300">simulated</strong> is a what-if ranking, never established. A matching hash proves a file is unchanged since it was hashed, not that its source was authentic. Nothing on this page is a confirmed finding of attack; confirmation remains an analyst action.</p></Panel>
    </>
  );
}
