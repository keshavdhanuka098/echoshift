import { ArrowDownToLine, ChevronLeft, ChevronRight, Flag, LogIn, RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Btn, Chip, EmptyState, PageHeader, Panel, Select, cx } from '../components/dash/kit';
import { CiteChip, InfoNote } from '../components/dash/forensic';
import { fmtDelta, fmtTime } from '../lib/forensics/format';
import { LOOKBACKS, buildReversal, findAnchors, type RStep } from '../lib/forensics/reversal';
import { SOURCE_LABEL } from '../lib/forensics/sources';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { NoCase, NoEvidence, TLGlyph, useCase } from './common';

type Show = 'observed' | 'inferred';

export default function AttackReversal({ route }: { route: WRoute }) {
  const { s, inv, ev, analysis, cfs } = useCase();
  const anchors = useMemo(() => findAnchors(ev, analysis), [ev, analysis]);
  const [anchorId, setAnchorId] = useState<string>(route.p1 ?? '');
  const [look, setLook] = useState('6h');
  const [cursor, setCursor] = useState<number | null>(null); // null = show everything
  const [show, setShow] = useState<Record<Show, boolean>>({ observed: true, inferred: true });
  const [dist, setDist] = useState<string[]>([]);
  useEffect(() => { if (route.p1) setAnchorId(route.p1); }, [route.p1]);
  useEffect(() => { setCursor(null); setDist([]); }, [anchorId, inv?.id]);
  const id = ev.some((e) => e.events.some((x) => x.id === anchorId)) ? anchorId : anchors[0]?.id ?? '';
  const lookMs = LOOKBACKS.find((l) => l.id === look)!.ms;
  const full = useMemo(() => (id ? buildReversal(ev, analysis, cfs, id, { lookbackMs: lookMs }) : null), [ev, analysis, cfs, id, lookMs]);
  const r = useMemo(() => (id ? buildReversal(ev, analysis, cfs, id, { lookbackMs: lookMs, exclude: new Set(dist) }) : null), [ev, analysis, cfs, id, lookMs, dist]);
  const tz = s.settings.tz;

  if (!inv) return <NoCase />;
  const head = <PageHeader title="Incident Timeline Attack Reversal" sub="Start from a suspicious event and walk backwards through everything that shares a user, session, device, address or record with it. Recorded events and inferred links are kept visibly apart." />;
  if (!ev.length) return <>{head}<NoEvidence what="The reverse trace" /></>;
  if (!anchors.length || !r || !full) return <>{head}<EmptyState icon={<Undo2 size={22} />} title="No suspicious event to start from" body="Nothing in this case is flagged by a contradiction, missing record, alert or data change. When the evidence shows something suspicious, it will appear here as a starting point." /></>;

  const anchor = r.steps.find((x) => x.direction === 'anchor')!;
  const lost = full.steps.filter((x) => !r.steps.some((y) => y.id === x.id));
  const visible = r.steps.filter((x) => (x.kind === 'observed' ? show.observed : show.inferred));
  const shown = cursor === null ? visible : visible.slice(0, cursor + 1);
  const cur = cursor === null ? null : visible[cursor];
  const T = (ms: number) => fmtTime(ms, tz, true);
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); setCursor((c) => Math.min(visible.length - 1, (c ?? 0) + 1)); }
    if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); setCursor((c) => Math.max(0, (c ?? visible.length - 1) - 1)); }
  };
  const badges = (x: RStep) => (
    <>
      {x.direction === 'anchor' && <Badge tone="rose"><Flag size={10} />starting point</Badge>}
      {r.firstSuspicious?.id === x.id && <Badge tone="orange">first suspicious</Badge>}
      {r.entryPoint?.step.id === x.id && <Badge tone="violet"><LogIn size={10} />entry candidate</Badge>}
    </>
  );

  return (
    <>
      {head}
      <Panel className="mb-5">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
          <Select label="Start from this suspicious event" value={id} onChange={(e) => setAnchorId(e.target.value)}>
            {anchors.map((a) => <option key={a.id} value={a.id}>{fmtTime(a.ts, tz)} · {a.title} · {a.evidenceName}</option>)}
          </Select>
          <div><p className="mb-1 text-xs font-medium text-slate-400">Look back</p><div className="flex flex-wrap gap-2" role="group" aria-label="Look-back window">{LOOKBACKS.map((l) => <Chip key={l.id} active={look === l.id} onClick={() => setLook(l.id)}>{l.label}</Chip>)}</div></div>
        </div>
        <p className="mt-3 text-xs text-slate-500">Why this event: {anchors.find((a) => a.id === id)?.reason}.</p>
      </Panel>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card label="First suspicious event" tone="orange" step={r.firstSuspicious} anchorTs={anchor.ts} tz={tz} empty="No earlier flagged event within the look-back window." />
        <Card label="Potential entry point (inferred)" tone="violet" step={r.entryPoint?.step} anchorTs={anchor.ts} tz={tz} empty="Not determinable from this evidence." extra={r.entryPoint && <><Badge tone={r.entryPoint.confidence === 'medium' ? 'amber' : 'slate'}>{r.entryPoint.confidence} confidence</Badge><ul className="mt-2 space-y-1 text-[11px] text-slate-400">{r.entryPoint.reasons.map((x) => <li key={x}>• {x}</li>)}</ul></>} />
        <Facts title="Related users and devices" items={[...r.users.map((u) => `user · ${u}`), ...r.devices.map((d) => `device · ${d}`), ...r.ips.map((i) => `address · ${i}`)]} empty="None recorded" />
        <Facts title="Affected services" items={r.services.map((x) => `${x.host} · ${x.source}`)} empty="None recorded" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Panel title="Reverse trace" eyebrow={`${visible.length} step${visible.length === 1 ? '' : 's'} back from the incident`}
          actions={<><Btn size="sm" onClick={() => setCursor((c) => (c === null ? 0 : c))} disabled={cursor !== null}>Walk step by step</Btn>
            <Btn size="sm" onClick={() => setCursor(null)} disabled={cursor === null}>Show all</Btn></>}>
          <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Show">
            <Chip active={show.observed} onClick={() => setShow({ ...show, observed: !show.observed })}>Recorded events</Chip>
            <Chip active={show.inferred} onClick={() => setShow({ ...show, inferred: !show.inferred })}>Inferred / missing</Chip>
            {cursor !== null && <span className="ml-auto flex items-center gap-1.5">
              <Btn size="sm" aria-label="Step forward in time" onClick={() => setCursor(Math.max(0, cursor - 1))} disabled={cursor === 0}><ChevronRight size={14} className="rotate-180" /></Btn>
              <span className="font-mono text-xs text-slate-400" aria-live="polite">{cursor + 1} / {visible.length}</span>
              <Btn size="sm" variant="primary" onClick={() => setCursor(Math.min(visible.length - 1, cursor + 1))} disabled={cursor >= visible.length - 1}>Step back<ChevronLeft size={14} /></Btn>
              <Btn size="sm" aria-label="Reset to the incident" onClick={() => setCursor(0)}><RotateCcw size={13} /></Btn></span>}
          </div>
          <InfoNote>Newest at the top. <b>Recorded</b> steps appear in a source log. <b>Direct</b> links share a user, session, device or record with the chain. <b>Inferred</b> links share only an address, or come from the engine, and could be wrong.{cursor !== null && ' Use ↑ ↓ or j k to step.'}</InfoNote>
          <ol className="mt-4 space-y-2 outline-none" tabIndex={cursor !== null ? 0 : -1} onKeyDown={cursor !== null ? key : undefined} aria-label="Steps from the incident back in time">
            {shown.map((x, i) => (
              <li key={x.id} className={cx('rounded-xl border p-3 transition motion-reduce:transition-none', cur && x.id === cur.id ? 'border-cyan-echo/60 bg-cyan-echo/10' : x.direction === 'anchor' ? 'border-rose-500/40 bg-rose-500/5' : 'border-white/10', x.kind !== 'observed' && 'border-dashed')}
                aria-current={cur?.id === x.id ? 'step' : undefined}>
                <div className="flex items-start gap-3">
                  <span className="mt-0.5"><TLGlyph type={x.kind} size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-mono text-xs text-white">{T(x.ts)}</span>
                      {x.direction !== 'anchor' && <span className="font-mono text-[10px] text-slate-500">−{fmtDelta(anchor.ts - x.ts)}</span>}
                      <Badge tone={x.kind === 'observed' ? 'cyan' : x.kind === 'inferred' ? 'violet' : x.kind === 'missing' ? 'amber' : 'rose'}>{x.kind === 'observed' ? 'recorded' : x.kind}</Badge>{badges(x)}
                      {x.suspicious && x.direction !== 'anchor' && <Badge tone="amber">flagged</Badge>}</div>
                    <p className="mt-1 text-sm text-slate-100">{x.title}</p>
                    {x.detail !== x.title && <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{x.detail}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                      {x.evidenceId && <CiteChip c={{ evidenceId: x.evidenceId, eventId: x.eventId, label: `${x.evidenceName}:${x.line}` }} />}
                      {x.sourceKind && <span className="text-slate-500">{SOURCE_LABEL[x.sourceKind]}{x.host ? ` · ${x.host}` : ''}</span>}
                      {x.link && <span className={x.link.certainty === 'direct' ? 'text-emerald-300' : 'text-amber-300'} title={x.link.basis}>{x.link.certainty === 'direct' ? 'direct link' : 'inferred link'} · {x.link.via}</span>}
                    </div>
                    {i === shown.length - 1 && cursor !== null && x.link && <p className="mt-2 text-[11px] text-slate-500">{x.link.basis}.</p>}
                  </div>
                </div>
              </li>
            ))}
            {cursor !== null && cursor < visible.length - 1 && <li className="px-3 py-2 text-xs text-slate-600">{visible.length - 1 - cursor} earlier step{visible.length - 1 - cursor === 1 ? '' : 's'} not yet revealed</li>}
            {lost.length > 0 && cursor === null && lost.map((x) => <li key={x.id} className="rounded-xl border border-dashed border-white/10 p-3 text-xs text-slate-600 line-through">{T(x.ts)} · {x.title} <span className="no-underline">(depends on evidence you marked untrusted)</span></li>)}
            {visible.length === 1 && <li className="px-3 py-4 text-sm text-slate-500">Nothing earlier shares an identifier with this event within the chosen window. Try a longer look-back or add more evidence.</li>}
          </ol>
        </Panel>

        <div className="space-y-5">
          <Panel title="Subsequent activity" eyebrow="After the incident">
            {r.after.length === 0 ? <p className="text-sm text-slate-500">No linked activity followed within the next hour.</p> : (
              <ol className="space-y-2">{r.after.slice(0, 12).map((x) => (
                <li key={x.id} className="rounded-lg border border-white/10 p-2.5 text-xs"><span className="font-mono text-[10px] text-slate-500">{T(x.ts)} · +{fmtDelta(x.ts - anchor.ts)}</span><p className="text-slate-200">{x.title}</p><p className="text-slate-500">{x.evidenceName ?? 'Engine'}{x.link ? ` · ${x.link.certainty} link via ${x.link.via}` : ''}</p></li>))}</ol>
            )}
          </Panel>
          <Panel title="Evidence dependencies" eyebrow="What if a file cannot be trusted?">
            <p className="mb-3 text-xs text-slate-400">Mark a file as untrusted to see which steps of the trace stop being supported without it.</p>
            <ul className="space-y-2">{full.dependencies.map((d) => (
              <li key={d.evidenceId}><label className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 p-2.5 text-xs hover:border-white/25">
                <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={dist.includes(d.evidenceId)} onChange={() => setDist((p) => (p.includes(d.evidenceId) ? p.filter((x) => x !== d.evidenceId) : [...p, d.evidenceId]))} />
                <span className="min-w-0 flex-1 truncate text-slate-200">{d.name}</span><span className="font-mono text-slate-500">{d.stepIds.length} step{d.stepIds.length === 1 ? '' : 's'}</span></label></li>))}</ul>
            {dist.length > 0 && <p role="status" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/5 p-2.5 text-xs text-amber-100">Without {dist.length} file{dist.length > 1 ? 's' : ''}, {lost.length} of {full.steps.length} steps in the trace disappear{r.entryPoint && r.entryPoint.step.id !== full.entryPoint?.step.id ? ' and the entry-point candidate changes' : ''}.</p>}
          </Panel>
          <Panel title="Next" pad>
            <div className="flex flex-wrap gap-2"><Btn size="sm" onClick={() => go('graph')}>Evidence graph</Btn><Btn size="sm" onClick={() => go('timeline')}>Full timeline</Btn><Btn size="sm" onClick={() => go('reports')}><ArrowDownToLine size={13} />Include in report</Btn></div>
          </Panel>
        </div>
      </div>
    </>
  );
}

function Card({ label, tone, step, anchorTs, tz, empty, extra }: { label: string; tone: 'orange' | 'violet'; step?: RStep; anchorTs: number; tz: 'utc' | 'local'; empty: string; extra?: React.ReactNode }) {
  return (
    <section className="glass rounded p-4" aria-label={label}>
      <Badge tone={tone}>{label}</Badge>
      {step ? <><p className="mt-3 text-sm font-medium text-white">{step.title}</p><p className="mt-1 font-mono text-[11px] text-slate-400">{fmtTime(step.ts, tz, true)}{step.ts !== anchorTs && ` · −${fmtDelta(anchorTs - step.ts)}`}</p>
        {step.evidenceId && <div className="mt-2"><CiteChip c={{ evidenceId: step.evidenceId, eventId: step.eventId, label: `${step.evidenceName}:${step.line}` }} /></div>}{extra}</> : <p className="mt-3 text-xs text-slate-500">{empty}</p>}
    </section>
  );
}
function Facts({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <section className="glass rounded p-4" aria-label={title}>
      <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">{title}</p>
      {items.length ? <ul className="mt-2 flex flex-wrap gap-1.5">{items.map((x) => <li key={x} className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-slate-200">{x}</li>)}</ul> : <p className="mt-2 text-xs text-slate-500">{empty}</p>}
    </section>
  );
}
