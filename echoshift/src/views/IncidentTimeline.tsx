import { ChevronLeft, ChevronRight, ShieldAlert, Waypoints, ZoomIn } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Btn, Chip, EmptyState, Meter, Modal, Mono, PageHeader, Panel, Textarea, Input, cx } from '../components/dash/kit';
import { fmtDateTime, fmtTime, pct } from '../lib/forensics/format';
import { buildTimeline, TL_META, type TLItem, type TLType } from '../lib/forensics/timeline';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { addConfirmation, revokeConfirmation } from '../store/workspace';
import { NoCase, NoEvidence, TLGlyph, TL_COLOR, useCase } from './common';

const TYPES: TLType[] = ['observed', 'inferred', 'missing', 'confirmed'];

export default function IncidentTimeline({ route }: { route: WRoute }) {
  void route;
  const { s, inv, ev, analysis, cfs } = useCase();
  const [types, setTypes] = useState<Set<TLType>>(new Set(TYPES));
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [selId, setSelId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const tz = s.settings.tz;

  const all = useMemo(() => buildTimeline(ev, analysis, cfs, showAll), [ev, analysis, cfs, showAll]);
  const items = useMemo(() => all.filter((i) => types.has(i.type) && (!flaggedOnly || i.flagged)), [all, types, flaggedOnly]);
  if (!inv) return <NoCase />;
  if (!ev.length) return <><PageHeader title="Incident Timeline" /><NoEvidence what="The timeline" /></>;

  const counts = (t: TLType) => all.filter((i) => i.type === t).length;
  const sel = all.find((i) => i.id === selId) ?? null;
  const idx = sel ? items.findIndex((i) => i.id === sel.id) : -1;
  const step = (d: number) => { if (!items.length) return; const n = idx < 0 ? (d > 0 ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, idx + d)); setSelId(items[n].id); };

  // timeline geometry
  const lanes = [...new Set(items.map((i) => i.lane))].sort((a, b) => {
    const rank = (l: string) => (l === 'Engine inference' ? 1 : l === 'Expected evidence' ? 2 : l === 'Analyst confirmation' ? 3 : 0);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const min = items.length ? items[0].ts : 0, max = items.length ? items[items.length - 1].ts : 1;
  const span = Math.max(1, max - min), W = 960 * zoom, PAD = 40;
  const x = (t: number) => PAD + ((t - min) / span) * (W - PAD * 2);
  const ticks = Array.from({ length: 7 }, (_, i) => min + (span * i) / 6);
  const rows = new Map<string, number>();
  const rowOf = new Map<string, number>();
  items.forEach((i) => { const key = i.lane; const prev = rows.get(key + ':' + Math.floor(x(i.ts) / 22)) ?? 0; rows.set(key + ':' + Math.floor(x(i.ts) / 22), prev + 1); rowOf.set(i.id, prev % 3); });

  const toggleType = (t: TLType) => setTypes((p) => { const n = new Set(p); if (n.has(t)) n.delete(t); else n.add(t); return n; });

  return (
    <>
      <PageHeader title="Incident Timeline" sub="The chronological sequence of what was recorded, what the engine infers, what is missing and what an analyst has confirmed. Each kind has its own shape."
        actions={<><Btn size="sm" onClick={() => step(-1)} aria-label="Previous event"><ChevronLeft size={15} />Prev</Btn><Btn size="sm" onClick={() => step(1)} aria-label="Next event">Next<ChevronRight size={15} /></Btn></>} />

      <Panel className="mb-5">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter timeline by event kind">
          {TYPES.map((t) => <Chip key={t} active={types.has(t)} onClick={() => toggleType(t)} count={counts(t)}><span className="mr-1.5 inline-flex align-middle"><TLGlyph type={t} size={12} /></span>{TL_META[t].label}</Chip>)}
          <span className="mx-1 h-5 w-px bg-white/10" />
          <Chip active={flaggedOnly} onClick={() => setFlaggedOnly(!flaggedOnly)}>Flagged only</Chip>
          <Chip active={showAll} onClick={() => setShowAll(!showAll)}>Include unclassified log lines</Chip>
          <label className="ml-auto flex items-center gap-2 text-xs text-slate-400"><ZoomIn size={14} />Zoom
            <input type="range" min={1} max={40} step={1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Timeline zoom" className="w-28 accent-cyan-400" /><span className="w-8 font-mono">{zoom}×</span></label>
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500">{TYPES.map((t) => <li key={t} className="flex items-center gap-1.5"><TLGlyph type={t} size={11} />{TL_META[t].hint}</li>)}</ul>
      </Panel>

      {items.length === 0 ? (
        <EmptyState icon={<Waypoints size={22} />} title={all.length ? 'Nothing matches these filters' : 'No timeline events'} body={all.length ? 'Re-enable an event kind or turn off “Flagged only”.' : 'None of the evidence contains classifiable events. Turn on “Include unclassified log lines” to see raw activity.'}
          action={all.length ? <Btn onClick={() => { setTypes(new Set(TYPES)); setFlaggedOnly(false); }}>Reset filters</Btn> : <Btn onClick={() => setShowAll(true)}>Include unclassified lines</Btn>} />
      ) : (
        <>
          <Panel pad={false} className="mb-5">
            <div className="flex">
              <div className="shrink-0 border-r border-white/10 bg-[#0B1118]/60" style={{ width: 150 }}>
                <div className="h-8 border-b border-white/10" />
                {lanes.map((l) => <div key={l} className="flex h-[84px] items-center border-b border-white/5 px-3 text-[11px] leading-tight text-slate-400">{l}</div>)}
              </div>
              <div className="dash-scroll min-w-0 flex-1 overflow-x-auto">
                <div className="relative" style={{ width: W }}>
                  <div className="relative h-8 border-b border-white/10">{ticks.map((t, i) => <span key={i} className="absolute top-2 -translate-x-1/2 font-mono text-[10px] text-slate-500" style={{ left: x(t) }}>{fmtTime(t, tz, span < 20_000)}</span>)}</div>
                  {lanes.map((l) => (
                    <div key={l} className="relative h-[84px] border-b border-white/5">
                      {ticks.map((t, i) => <span key={i} className="absolute inset-y-0 w-px bg-white/[0.04]" style={{ left: x(t) }} />)}
                      {items.filter((i) => i.lane === l).map((i) => (
                        <button key={i.id} type="button" onClick={() => setSelId(i.id)} aria-label={`${TL_META[i.type].label}: ${i.title} at ${fmtTime(i.ts, tz, true)}`} aria-pressed={i.id === selId}
                          title={`${fmtTime(i.ts, tz, true)} · ${i.title}`}
                          className={cx('absolute -translate-x-1/2 rounded-full p-0.5 transition hover:scale-125 focus:outline-none focus-visible:ring-2 focus-visible:ring-white', i.id === selId && 'scale-150 ring-2 ring-white/80')}
                          style={{ left: x(i.ts), top: 10 + (rowOf.get(i.id) ?? 0) * 24, background: i.flagged ? `${TL_COLOR[i.type]}22` : undefined }}>
                          <TLGlyph type={i.type} size={16} />
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          <div className="grid gap-5 xl:grid-cols-[1fr_400px]">
            <Panel title="Chronological sequence" eyebrow={`${items.length} event${items.length > 1 ? 's' : ''}`} pad={false}>
              <ol className="max-h-[560px] divide-y divide-white/5 overflow-y-auto" aria-label="Chronological events">
                {items.map((i) => (
                  <li key={i.id}><button type="button" onClick={() => setSelId(i.id)} aria-current={i.id === selId}
                    className={cx('flex w-full items-start gap-3 px-5 py-3 text-left', i.id === selId ? 'bg-cyan-echo/10' : 'hover:bg-white/[0.03]')}>
                    <span className="w-24 shrink-0 pt-0.5 font-mono text-[11px] text-slate-400">{fmtTime(i.ts, tz, true)}</span>
                    <span className="mt-0.5 shrink-0"><TLGlyph type={i.type} size={15} /></span>
                    <span className="min-w-0 flex-1"><span className="block text-sm text-white">{i.title}</span><span className="block truncate text-xs text-slate-500">{i.lane}</span></span>
                    {i.flagged && <Badge tone={i.type === 'confirmed' ? 'rose' : 'amber'}>flagged</Badge>}
                  </button></li>
                ))}
              </ol>
            </Panel>
            <Detail item={sel} onConfirm={() => setConfirming(true)} tz={tz} idx={idx} total={items.length} onStep={step} />
          </div>
        </>
      )}
      {confirming && sel && <ConfirmModal item={sel} onClose={() => setConfirming(false)} />}
    </>
  );
}

function Detail({ item, onConfirm, tz, idx, total, onStep }: { item: TLItem | null; onConfirm: () => void; tz: 'utc' | 'local'; idx: number; total: number; onStep: (d: number) => void }) {
  const { ev, cfs } = useCase();
  if (!item) return <Panel title="Event details" eyebrow="Select an event"><p className="text-sm text-slate-500">Select a marker or a row to see how it is known, what it is based on and what it means.</p></Panel>;
  const cf = item.type === 'confirmed' ? cfs.find((c) => `cf:${c.id}` === item.id) : undefined;
  return (
    <Panel title={item.title} eyebrow={TL_META[item.type].label} actions={<span className="font-mono text-[11px] text-slate-500">{idx + 1}/{total}</span>}>
      <div className="flex flex-wrap items-center gap-2"><TLGlyph type={item.type} /><Mono className="text-slate-300">{fmtDateTime(item.ts, tz, true)}</Mono>{item.flagged && <Badge tone="amber">flagged</Badge>}</div>
      <p className="mt-1 text-xs text-slate-500">{TL_META[item.type].hint}. Lane: {item.lane}</p>
      <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{item.detail}</p>
      {item.confidence !== undefined && <div className="mt-4"><div className="mb-1 flex justify-between text-xs text-slate-400"><span>Inference confidence</span><span className="font-mono">{pct(item.confidence)}</span></div><Meter value={item.confidence} tone="violet" label="Inference confidence" /><p className="mt-1 text-[10px] text-slate-500">Product of the reliabilities of the records it is based on.</p></div>}
      {item.type === 'observed' && item.basis[0] && <pre className="dash-scroll mt-4 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-ink/80 p-3 font-mono text-[11px] text-slate-300">{item.basis[0]}</pre>}
      {item.evidenceIds.length > 0 && <div className="mt-4"><p className="mb-1.5 font-mono text-[10px] uppercase tracking-widest text-slate-500">Evidence</p><ul className="space-y-1">{item.evidenceIds.map((id, k) => { const e = ev.find((x) => x.id === id); return e && <li key={id}><button type="button" onClick={() => go('evidence', id, item.eventIds[k])} className="text-xs text-cyan-echo hover:underline">{e.name} →</button></li>; })}</ul></div>}
      <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
        <Btn size="sm" onClick={() => onStep(-1)}><ChevronLeft size={14} />Prev</Btn><Btn size="sm" onClick={() => onStep(1)}>Next<ChevronRight size={14} /></Btn>
        {item.type !== 'confirmed' && <Btn size="sm" variant="danger" onClick={onConfirm}><ShieldAlert size={14} />Confirm as manipulation…</Btn>}
        {cf && <Btn size="sm" variant="danger" onClick={() => revokeConfirmation(cf.id)}>Revoke finding</Btn>}
      </div>
    </Panel>
  );
}

function ConfirmModal({ item, onClose }: { item: TLItem; onClose: () => void }) {
  const { inv, ev } = useCase();
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string[]>(item.evidenceIds);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title="Confirm manipulation finding" wide>
      <p className="mb-4 rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-amber-100">Confirming records your professional judgement that a record was manipulated. It requires a written rationale and at least two evidence files, and it appears in the report as an analyst finding, not an automated result.</p>
      <div className="space-y-4">
        <Input label="Finding" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Textarea label="Rationale (min. 20 characters)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What independent evidence shows the record was altered, deleted or fabricated?" />
        <fieldset><legend className="mb-1 text-xs font-medium text-slate-400">Supporting evidence (select at least 2)</legend>
          <ul className="space-y-1.5">{ev.map((e) => (
            <li key={e.id}><label className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 px-3 py-2 text-sm hover:border-white/25">
              <input type="checkbox" className="accent-cyan-400" checked={picked.includes(e.id)} onChange={() => setPicked((p) => (p.includes(e.id) ? p.filter((x) => x !== e.id) : [...p, e.id]))} />{e.name}<span className="ml-auto text-xs text-slate-500">{e.sourceName.split(' · ')[0]}</span></label></li>))}</ul></fieldset>
        {err && <p role="alert" className="text-sm text-rose-300">{err}</p>}
        <div className="flex justify-end gap-2"><Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="danger" onClick={() => { const e = addConfirmation({ invId: inv!.id, title, note, evidenceIds: picked, ts: item.ts }); if (e) setErr(e); else onClose(); }}>Record finding</Btn></div>
      </div>
    </Modal>
  );
}
