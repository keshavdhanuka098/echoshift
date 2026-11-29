import { ExternalLink, Search } from 'lucide-react';
import { useState } from 'react';
import { Badge, Btn, Chip, EmptyState, Mono, Panel, cx } from '../../components/dash/kit';
import { fmtDateTime, fmtDelta } from '../../lib/forensics/format';
import { go } from '../../hooks/useWorkspaceRoute';
import { BASIS_LABEL, ISSUE_LABEL, NOMINAL_CLOCK_TOLERANCE_MS, type TEvent, type TIssue, type TruthReport } from '../../lib/forensics/truth';
import { SectionLabel, TrustBadge } from './shared';

const SEV_COLOR = { high: '#E05252', medium: '#E6A23C', low: '#7C94AF' } as const;
const ROWS = 80;

export function TemporalPanel({ report }: { report: TruthReport }) {
  const t = report.temporal;
  const [focus, setFocus] = useState<{ a: number; b: number } | null>(null);
  const [issueId, setIssueId] = useState<string | null>(null);
  const [evId, setEvId] = useState<string | null>(null);
  const [flagged, setFlagged] = useState(false);
  const [lanes, setLanes] = useState<Set<string>>(new Set(report.evidence.map((e) => e.id)));
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(ROWS);
  if (!t.span || t.events.length === 0) return <EmptyState icon={<Search size={22} />} title="No timestamped events" body="None of the evidence contains lines with a recognisable timestamp, so no timeline can be reconstructed." />;

  const span = focus ?? { a: t.span.start - 5000, b: t.span.end + 5000 };
  const W = Math.max(1, span.b - span.a), pos = (ms: number) => ((ms - span.a) / W) * 100;
  const issue = t.issues.find((i) => i.id === issueId) ?? null;
  const byId = new Map(t.events.map((e) => [e.id, e]));
  const visible = t.events.filter((e) => lanes.has(e.evidenceId) && e.hi >= span.a && e.lo <= span.b);
  const rows = visible.filter((e) => (!flagged || e.issueIds.length) && (!q || `${e.message} ${e.evidenceName} ${e.actor ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const sel = (evId && byId.get(evId)) || null;
  const focusIssue = (i: TIssue) => { const pad = Math.max((i.end - i.start) * 0.6, 8000); setFocus({ a: i.start - pad, b: i.end + pad }); setIssueId(i.id); setEvId(i.eventIds[0] ?? null); };
  const ticks = Array.from({ length: 6 }, (_, k) => span.a + (W * k) / 5);
  const sevOf = (e: TEvent) => (e.issueIds.length ? (['high', 'medium', 'low'] as const).find((s) => t.issues.some((i) => e.issueIds.includes(i.id) && i.severity === s)) : undefined);
  const evidenceLanes = report.evidence.filter((e) => lanes.has(e.id));

  return (
    <div className="space-y-4">
      <Panel eyebrow="Clock model" title="Timestamp sources" actions={<Badge tone="amber">tolerance is an assumption</Badge>}>
        <p className="mb-3 max-w-3xl text-xs leading-relaxed text-slate-400">{t.notes.join(' ')} Ordering between two records is only called established when they are further apart than their combined uncertainty.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs">
          <thead><tr className="ev-label"><th className="py-1.5 pr-3 font-normal">Evidence</th><th className="pr-3 font-normal">Trust</th><th className="pr-3 font-normal">Events</th><th className="pr-3 font-normal">Timestamp notation</th><th className="font-normal">Measured offset vs other sources</th></tr></thead>
          <tbody>{t.sources.map((s) => (
            <tr key={s.evidenceId} className="border-t border-white/[0.06] align-top">
              <td className="py-2 pr-3 text-slate-200">{s.name}</td><td className="pr-3"><TrustBadge s={report.trust[s.evidenceId].status} /></td><td className="pr-3 font-mono text-slate-400">{s.events}</td>
              <td className="pr-3 text-slate-400">{Object.keys(s.basis).map((b) => <span key={b} className="block">{BASIS_LABEL[b as keyof typeof BASIS_LABEL]} <span className="font-mono text-slate-500">×{s.basis[b as keyof typeof s.basis]}</span></span>)}</td>
              <td className="text-slate-400">{s.offsets.length ? s.offsets.map((o) => <span key={o.vsId} className="block">{o.medianMs >= 0 ? 'ahead of' : 'behind'} {o.vsName} by <Mono>{fmtDelta(o.medianMs)}</Mono> <span className="text-slate-500">({o.n} pair{o.n === 1 ? '' : 's'})</span></span>) : <span className="text-slate-500">No cross-source pair available. Offset not measured; nominal ±{NOMINAL_CLOCK_TOLERANCE_MS / 1000} s assumed.</span>}</td>
            </tr>))}</tbody></table></div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel eyebrow="Reconstruction" title="Merged timeline" actions={<>{focus && <Btn size="sm" onClick={() => { setFocus(null); setIssueId(null); }}>Show full span</Btn>}</>}>
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Evidence lanes">
            {report.evidence.map((e) => <Chip key={e.id} active={lanes.has(e.id)} onClick={() => setLanes((p) => { const n = new Set(p); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })}>{e.name}</Chip>)}
            <Chip active={flagged} onClick={() => setFlagged(!flagged)}>Flagged only</Chip>
          </div>
          <div className="overflow-x-auto"><div className="min-w-[640px]" data-testid="timeline-canvas">
            <div className="relative ml-40 h-6 border-b border-white/10">{ticks.map((x, i) => <span key={i} className="absolute -translate-x-1/2 font-mono text-[10px] text-slate-500" style={{ left: `${pos(x)}%` }}>{fmtDateTime(x, 'utc', W < 120_000).slice(11, W < 120_000 ? 23 : 19)}</span>)}</div>
            {evidenceLanes.map((e) => (
              <div key={e.id} className="flex items-stretch border-b border-white/[0.05]">
                <div className="w-40 shrink-0 truncate py-2 pr-3 text-[11px] text-slate-300" title={e.name}>{e.name}</div>
                <div className="relative h-9 flex-1">
                  {t.issues.filter((i) => (i.kind === 'time-gap' || i.kind === 'sequence-gap') && i.evidenceIds[0] === e.id && i.end >= span.a && i.start <= span.b).map((i) => (
                    <button key={i.id} type="button" onClick={() => focusIssue(i)} title={i.title} aria-label={i.title} className="absolute inset-y-1 min-w-[4px] border border-dashed border-amber-400/70 bg-amber-400/10 hover:bg-amber-400/20" style={{ left: `${Math.max(0, pos(i.start))}%`, width: `${Math.max(0.4, pos(Math.min(i.end, span.b)) - Math.max(0, pos(i.start)))}%` }} />))}
                  {t.events.filter((x) => x.evidenceId === e.id && x.hi >= span.a && x.lo <= span.b && (!flagged || x.issueIds.length)).map((x) => {
                    const sev = sevOf(x), left = Math.max(0, pos(x.lo)), w = Math.max(0.25, Math.min(100, pos(x.hi)) - left), color = sev ? SEV_COLOR[sev] : '#B4BECA';
                    return (
                      <button key={x.id} type="button" onClick={() => setEvId(x.id)} aria-label={`${x.evidenceName} line ${x.line}: ${x.message}`} className="group absolute top-1/2 h-4 -translate-y-1/2 focus:outline-none" style={{ left: `${left}%`, width: `${w}%`, minWidth: 6 }}>
                        <span aria-hidden className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 opacity-40" style={{ background: color }} />
                        <span aria-hidden className={cx('absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 border border-ink group-focus-visible:ring-2 group-focus-visible:ring-white', x.claim ? 'rotate-45' : 'rounded-full', sel?.id === x.id && 'ring-2 ring-white')} style={{ background: color }} />
                      </button>);
                  })}
                </div>
              </div>))}
          </div></div>
          <p className="mt-2 text-[11px] text-slate-500">Marker = normalised time. The bar behind it is the uncertainty interval. Diamonds are classified claims, circles are other lines. Dashed boxes are gaps. Colour shows the highest-severity issue on the event; every issue is also listed.</p>
          {t.truncated && <p className="mt-1 text-[11px] text-amber-300">Only the first 3,000 events by time are plotted. Issue detection used every event.</p>}
        </Panel>

        <Panel eyebrow="Findings" title={`Temporal issues (${t.issues.length})`} className="xl:max-h-[520px] xl:overflow-y-auto">
          {t.issues.length === 0 ? <p className="text-sm text-slate-400">No ordering, clock, duplicate or gap issues were detected in the evidence supplied. This does not prove the timestamps are right, only that they are mutually consistent.</p> : (
            <ul className="space-y-2" data-testid="issue-list">{t.issues.map((i) => (
              <li key={i.id}><button type="button" onClick={() => focusIssue(i)} className={cx('w-full rounded border p-2.5 text-left transition-colors hover:bg-white/5', issueId === i.id ? 'border-white/40 bg-white/[0.05]' : 'border-white/10')}>
                <span className="flex items-center gap-2"><span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: SEV_COLOR[i.severity] }} /><span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">{ISSUE_LABEL[i.kind]}</span><span className="ml-auto font-mono text-[10px] uppercase" style={{ color: SEV_COLOR[i.severity] }}>{i.severity}</span><span className="font-mono text-[10px] text-slate-600">{i.basis}</span></span>
                <span className="mt-1 block text-xs text-slate-200">{i.title}</span>
              </button></li>))}</ul>)}
          {issue && <div className="mt-3 border-t border-white/10 pt-3"><SectionLabel>Detail</SectionLabel><p className="text-xs leading-relaxed text-slate-300">{issue.detail}</p>
            {issue.coveredEventIds && issue.coveredEventIds.length > 0 && <p className="mt-2 text-[11px] text-amber-300">{issue.coveredEventIds.length} event(s) from other sources fall inside this window.</p>}</div>}
        </Panel>
      </div>

      {sel && (
        <Panel eyebrow="Event" title={`${sel.evidenceName} · line ${sel.line}`} actions={<Btn size="sm" onClick={() => go('evidence', sel.evidenceId, sel.id)}><ExternalLink size={13} />Open source line</Btn>}>
          <div className="grid gap-4 md:grid-cols-3" data-testid="event-detail">
            <div><SectionLabel>Original (as written)</SectionLabel><p className="break-all font-mono text-sm text-slate-100">{sel.tsRaw}</p><p className="mt-1 text-xs text-slate-500">{BASIS_LABEL[sel.basis]}{sel.offsetLabel && sel.offsetLabel !== 'Z' ? ` (${sel.offsetLabel})` : ''}</p></div>
            <div><SectionLabel>Normalised (UTC)</SectionLabel><p className="font-mono text-sm text-slate-100">{fmtDateTime(sel.normalized, 'utc', true)}</p><p className="mt-1 text-xs text-slate-500">Epoch {sel.normalized}</p></div>
            <div><SectionLabel>Uncertainty</SectionLabel><p className="font-mono text-sm text-slate-100">±{fmtDelta(sel.halfWidthMs)}</p><p className="mt-1 text-xs text-slate-500">{fmtDateTime(sel.lo, 'utc', true).slice(11, 23)} → {fmtDateTime(sel.hi, 'utc', true).slice(11, 23)} · resolution {fmtDelta(sel.resolutionMs)} + assumed clock tolerance {fmtDelta(NOMINAL_CLOCK_TOLERANCE_MS)}</p></div>
          </div>
          <p className="mt-3 break-all rounded bg-black/30 p-2 font-mono text-[11px] text-slate-300">{sel.raw}</p>
          {sel.issueIds.length > 0 && <ul className="mt-2 space-y-1">{sel.issueIds.map((id) => { const i = t.issues.find((x) => x.id === id)!; return <li key={id} className="text-xs text-slate-300"><span className="font-mono text-[10px] uppercase text-amber-300">{ISSUE_LABEL[i.kind]}</span> {i.title}</li>; })}</ul>}
        </Panel>
      )}

      <Panel eyebrow="Evidence table" title={`Events (${rows.length})`} actions={<label className="flex items-center gap-2 text-xs text-slate-400"><Search size={13} aria-hidden /><input value={q} onChange={(e) => { setQ(e.target.value); setLimit(ROWS); }} placeholder="Filter events…" aria-label="Filter events" className="w-44 rounded border border-white/10 bg-ink/70 px-2 py-1 text-xs text-slate-100 focus:border-cyan-echo/60 focus:outline-none" /></label>} pad>
        <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-xs">
          <thead><tr className="ev-label"><th className="py-1.5 pr-3 font-normal">Source · line</th><th className="pr-3 font-normal">Original timestamp</th><th className="pr-3 font-normal">Normalised (UTC)</th><th className="pr-3 font-normal">±</th><th className="pr-3 font-normal">Event</th><th className="font-normal">Flags</th></tr></thead>
          <tbody>{rows.slice(0, limit).map((e) => (
            <tr key={e.id} onClick={() => setEvId(e.id)} className={cx('cursor-pointer border-t border-white/[0.06] hover:bg-white/[0.04]', sel?.id === e.id && 'bg-white/[0.06]')}>
              <td className="py-1.5 pr-3 text-slate-300">{e.evidenceName} <span className="font-mono text-slate-500">:{e.line}</span></td>
              <td className="pr-3 font-mono text-slate-300">{e.tsRaw}</td><td className="pr-3 font-mono text-slate-100">{fmtDateTime(e.normalized, 'utc', true).slice(0, 23)}</td>
              <td className="pr-3 font-mono text-slate-500">{fmtDelta(e.halfWidthMs)}</td><td className="max-w-[320px] truncate pr-3 text-slate-300" title={e.message}>{e.message}</td>
              <td>{e.issueIds.length ? <span className="font-mono text-[10px] text-amber-300">{[...new Set(e.issueIds.map((id) => ISSUE_LABEL[t.issues.find((i) => i.id === id)!.kind]))].join(', ')}</span> : <span className="text-slate-600">—</span>}</td>
            </tr>))}</tbody></table></div>
        {rows.length === 0 && <p className="py-4 text-sm text-slate-500">No events match the current filters and time window.</p>}
        {rows.length > limit && <div className="mt-3"><Btn size="sm" onClick={() => setLimit(limit + ROWS)}>Show {Math.min(ROWS, rows.length - limit)} more</Btn></div>}
      </Panel>
    </div>
  );
}
