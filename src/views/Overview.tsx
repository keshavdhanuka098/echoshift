import { Activity, AlertTriangle, Briefcase, GitCompareArrows, Pause, Play, Plus, ShieldCheck, Siren } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { VerdictBanner } from '../components/dash/ShiftGauge';
import { AreaChart, Donut, Heatmap, PALETTE, Ring } from '../components/dash/charts';
import { Badge, Btn, DemoTag, EmptyState, Meter, PageHeader, Panel, SevBadge, cx } from '../components/dash/kit';
import { fmtAgo, fmtTime, pct } from '../lib/forensics/format';
import { portfolio } from '../lib/forensics/portfolio';
import { SOURCE_LABEL } from '../lib/forensics/sources';
import { buildTimeline } from '../lib/forensics/timeline';
import { go, type View, type WRoute } from '../hooks/useWorkspaceRoute';
import { useLiveFeed } from '../hooks/useLiveFeed';
import { setActive } from '../store/workspace';
import { NewInvestigationModal } from './NewInvestigation';
import { TLGlyph, useCase } from './common';

function Metric({ label, value, sub, icon, tone, to, tip }: { label: string; value: ReactNode; sub: ReactNode; icon: ReactNode; tone: string; to: View; tip?: string }) {
  return (
    <button type="button" onClick={() => go(to)} title={tip} className="glass brackets lift group relative overflow-hidden rounded-lg p-4 text-left hover:border-cyan-echo/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[2px] bg-current opacity-70 ${tone}`} />
      <div className="flex items-start justify-between"><p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">{label}</p><span className={tone}>{icon}</span></div>
      <p className="mt-3 font-mono text-2xl font-semibold text-slate-100">{value}</p><p className="mt-1 text-xs text-slate-500">{sub}</p>
    </button>
  );
}

export default function Overview({ route }: { route: WRoute }) {
  void route;
  const { s, inv, ev, analysis, cfs } = useCase();
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const { series, feed } = useLiveFeed(s.settings.liveFeed, paused);
  const p = useMemo(() => portfolio(s), [s]);
  const tz = s.settings.tz;
  const tl = useMemo(() => (inv ? buildTimeline(ev, analysis, cfs).filter((t) => t.flagged || t.type !== 'observed').slice(-6) : []), [inv, ev, analysis, cfs]);
  const c = analysis.clusters[0];
  const integPct = p.integrity.total ? Math.round((p.integrity.verified / p.integrity.total) * 100) : 0;
  const threatData = p.threat.map((t, i) => ({ label: t.label, value: t.count, color: t.id === 'none' ? '#42B883' : t.id === 'insufficient' ? '#64748B' : PALETTE[i % 4] }));
  const kinds = p.corr.kinds.map((k) => SOURCE_LABEL[k]);

  if (s.investigations.length === 0) return (
    <><PageHeader title="Overview" /><EmptyState icon={<Briefcase size={22} />} title="Your workspace is empty" body="Create an investigation to begin, or restore the demo cases from Settings."
      action={<div className="flex gap-2"><Btn variant="primary" onClick={() => setOpen(true)}>New investigation</Btn><Btn onClick={() => go('settings')}>Settings</Btn></div>} /><NewInvestigationModal open={open} onClose={() => setOpen(false)} /></>
  );

  return (
    <>
      <PageHeader title="Overview" sub={<span className="flex flex-wrap items-center gap-2">Portfolio-wide view across all investigations.{s.investigations.some((i) => i.isDemo) && <DemoTag />}</span>}
        actions={<Btn variant="primary" onClick={() => setOpen(true)}><Plus size={16} />New investigation</Btn>} />

      <VerdictBanner score={c?.score ?? null} level={c?.verdict.level ?? null} contradictions={c?.contradictions.length ?? 0} sources={c?.sourceIds.length ?? 0}
        caseId={inv?.id} caseTitle={inv?.title} integrity={integPct} recent={p.recent.slice(0, 6)} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Metric label="Total investigations" value={p.total} sub={`${p.active} active`} icon={<Briefcase size={18} />} tone="text-cyan-echo" to="investigations" />
        <Metric label="Suspicious events" value={p.suspicious} sub="events flagged by the engine" icon={<AlertTriangle size={18} />} tone="text-amber-400" to="evidence" />
        <Metric label="Evidence conflicts" value={p.conflicts} sub="contradictions between sources" icon={<GitCompareArrows size={18} />} tone="text-amber-400" to="consistency" />
        <Metric label="Critical incidents" value={p.critical} sub="critical severity, not closed" icon={<Siren size={18} />} tone="text-rose-400" to="investigations" />
        <Metric label="Evidence integrity" value={p.integrity.mismatch ? `${p.integrity.mismatch} mismatch` : `${integPct}%`} icon={<ShieldCheck size={18} />} tone={p.integrity.mismatch ? 'text-rose-400' : 'text-emerald-400'} to="evidence"
          sub={`${p.integrity.verified} verified · ${p.integrity.recorded} unreferenced · ${p.integrity.mismatch} mismatched`} tip="Verified = matches a reference hash. Unreferenced = hash recorded at ingestion only." />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Live investigation activity" eyebrow="Simulated feed" className="lg:col-span-2"
          actions={<><DemoTag /><Btn size="sm" onClick={() => setPaused(!paused)} disabled={!s.settings.liveFeed} aria-label={paused ? 'Resume feed' : 'Pause feed'}>{paused ? <><Play size={13} />Resume</> : <><Pause size={13} />Pause</>}</Btn></>}>
          {!s.settings.liveFeed ? <p className="py-10 text-center text-sm text-slate-500">The simulated feed is off. It replays sample events from the bundled demo cases and is not connected to any real sensor. Turn it on in Settings if you want to preview it.</p> : (
            <div className="grid gap-5 md:grid-cols-[1fr_280px]">
              <div><AreaChart data={series} height={270} ariaLabel="Events per interval, simulated" unit=" events" /><p className="mt-1 text-[11px] text-slate-500">Events per 2-second interval · demo stream, not connected to a real sensor</p></div>
              <ul className="space-y-2" aria-label="Latest simulated events" aria-live="off">
                {feed.length === 0 && <li className="text-xs text-slate-500">Waiting for events…</li>}
                {feed.map((f) => (
                  <li key={f.id}><button type="button" onClick={() => { setActive(f.invId); go('investigations', f.invId); }} className="flex w-full gap-2 rounded-lg border border-white/5 p-2 text-left hover:bg-white/5">
                    <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', f.level === 'alert' ? 'bg-rose-500' : f.level === 'warn' ? 'bg-amber-400' : 'bg-steel-light')} /><span className="min-w-0"><span className="block truncate text-xs text-slate-200">{f.text}</span><span className="block truncate text-[10px] text-slate-500">{f.src} · {fmtAgo(f.at)}</span></span></button></li>
                ))}
              </ul>
            </div>)}
        </Panel>

        <Panel title="System consistency monitor" eyebrow={inv ? inv.id : 'Active case'}>
          <div className="flex items-center gap-5"><Ring value={c?.score ?? null} label="consistent" size={118} color={c ? (c.score! >= 70 ? '#42B883' : c.score! >= 45 ? '#E6A23C' : '#E05252') : '#64748B'} />
            <div className="min-w-0 text-xs text-slate-400">{c ? <><Badge tone={c.verdict.level === 'consistent' ? 'emerald' : c.verdict.level === 'suspicious' ? 'rose' : 'amber'}>{c.verdict.level}</Badge><p className="mt-2">{c.contradictions.length} contradiction(s) across {c.sourceIds.length} sources</p></> : <p>No cross-source activity in the active case yet.</p>}</div></div>
          <p className="mb-2 mt-5 font-mono text-[10px] uppercase tracking-widest text-slate-500">Average source reliability</p>
          <ul className="space-y-2.5">{p.sourceReliability.slice(0, 5).map((r) => <li key={r.kind}><div className="mb-1 flex justify-between text-xs"><span className="text-slate-300">{r.label}</span><span className="font-mono text-slate-400">{pct(r.value)}</span></div><Meter value={r.value} tone="violet" label={r.label} /></li>)}</ul>
        </Panel>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Recent suspicious events" eyebrow="Across all cases" className="lg:col-span-1">
          {p.recent.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">No suspicious events.</p> : (
            <ul className="divide-y divide-white/5">{p.recent.slice(0, 6).map((e) => (
              <li key={e.id}><button type="button" onClick={() => { setActive(e.invId); go('consistency'); }} className="w-full py-2.5 text-left hover:bg-white/[0.03]">
                <div className="flex items-center gap-2"><SevBadge s={e.severity} /><span className="truncate text-sm text-white">{e.title}</span></div>
                <p className="mt-1 truncate text-xs text-slate-500">{e.invId} · {e.detail}</p></button></li>))}</ul>)}
        </Panel>
        <Panel title="Threat distribution" eyebrow="Leading explanation per case">
          {threatData.length ? <Donut data={threatData} center={String(p.total)} sub="cases" /> : <p className="text-sm text-slate-500">No data.</p>}
          <p className="mt-3 text-[11px] text-slate-500">Each case counted once by its top-ranked explanation. These are hypotheses, not confirmed threats.</p>
        </Panel>
        <Panel title="Evidence correlation overview" eyebrow="Source agreement, all cases">
          {kinds.length > 1 ? <Heatmap rows={kinds} cols={kinds} cells={p.corr.cells} ariaLabel="Average agreement between source types" /> : <p className="text-sm text-slate-500">Needs evidence from two or more source types.</p>}
        </Panel>
      </div>

      <Panel title="Incident timeline" eyebrow={inv ? `${inv.id}: flagged, inferred and missing` : 'Active case'} actions={<Btn size="sm" onClick={() => go('timeline')}>Open full timeline</Btn>}>
        {tl.length === 0 ? <p className="py-4 text-sm text-slate-500">{ev.length ? 'No flagged events in the active case.' : 'The active case has no evidence yet.'}</p> : (
          <ol className="relative space-y-3 border-l border-white/10 pl-6">{tl.map((t) => (
            <li key={t.id} className="relative"><span className="absolute -left-[33px] top-0.5 grid h-5 w-5 place-items-center rounded-full bg-ink"><TLGlyph type={t.type} size={14} /></span>
              <p className="font-mono text-[11px] text-slate-500">{fmtTime(t.ts, tz, true)} · {t.lane}</p><p className="text-sm text-slate-200">{t.title}</p></li>))}</ol>)}
      </Panel>
      <p className="mt-6 flex items-center gap-2 text-xs text-slate-600"><Activity size={13} />Metrics are computed from the evidence loaded in this browser. Demo cases are simulated.</p>
      <NewInvestigationModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
