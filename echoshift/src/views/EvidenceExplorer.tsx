import { AlertTriangle, Check, Copy, FileSearch, FileText, ShieldAlert, ShieldCheck, ShieldQuestion, Trash2, UploadCloud, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Btn, Chip, EmptyState, Input, Mono, PageHeader, Panel, Select, cx } from '../components/dash/kit';
import { fmtBytes, fmtDateTime, fmtDelta, fmtTime } from '../lib/forensics/format';
import { ingestText, isSha256, readFileForIngest } from '../lib/forensics/parser';
import { CLAIM_LABEL, SOURCE_LABEL } from '../lib/forensics/sources';
import type { ClaimKind, EvidenceItem, IntegrityStatus, LogEvent, SourceKind } from '../lib/forensics/types';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { addEvidence, reassignSource, removeEvidence, setReferenceHash, toast, verifyOne } from '../store/workspace';
import { NoCase, useCase } from './common';

const INTEGRITY: Record<IntegrityStatus, { label: string; tone: 'emerald' | 'amber' | 'rose'; icon: React.ReactNode; long: string }> = {
  verified: { label: 'Verified', tone: 'emerald', icon: <ShieldCheck size={12} />, long: 'Hash matches the supplied reference hash' },
  recorded: { label: 'Hash recorded', tone: 'amber', icon: <ShieldQuestion size={12} />, long: 'Hash captured at ingestion; no reference hash to compare against' },
  mismatch: { label: 'Mismatch', tone: 'rose', icon: <ShieldAlert size={12} />, long: 'Hash does not match the reference' },
};
export const IntegrityBadge = ({ s }: { s: IntegrityStatus }) => <span title={INTEGRITY[s].long}><Badge tone={INTEGRITY[s].tone}>{INTEGRITY[s].icon}{INTEGRITY[s].label}</Badge></span>;

interface Staged { key: string; name: string; state: 'parsing' | 'ready' | 'error'; error?: string; item?: EvidenceItem; refInput: string; dup?: string }

export default function EvidenceExplorer({ route }: { route: WRoute }) {
  const { s, inv, ev, analysis } = useCase();
  const [sel, setSel] = useState<string>('all');
  const [tab, setTab] = useState<'events' | 'details' | 'raw'>('events');
  const [eventId, setEventId] = useState<string | undefined>();
  const [staged, setStaged] = useState<Staged[]>([]);
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // deep links from search / other views
  useEffect(() => {
    if (route.p1 && ev.some((e) => e.id === route.p1)) { setSel(route.p1); setTab('events'); }
    if (route.p2) setEventId(route.p2);
  }, [route.p1, route.p2, ev]);
  useEffect(() => { if (sel !== 'all' && !ev.some((e) => e.id === sel)) setSel('all'); }, [ev, sel]);

  const stageFiles = useCallback(async (files: File[]) => {
    if (!inv) return;
    const sidecars = new Map<string, string>();
    const real: File[] = [];
    for (const f of files) {
      if (/\.sha256(sum)?$/i.test(f.name)) {
        try { const m = (await f.text()).match(/\b[a-f0-9]{64}\b/i); if (m) sidecars.set(f.name.replace(/\.sha256(sum)?$/i, ''), m[0].toLowerCase()); } catch { /* ignore */ }
      } else real.push(f);
    }
    const rows: Staged[] = real.map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, name: f.name, state: 'parsing', refInput: sidecars.get(f.name) ?? '' }));
    setStaged((p) => [...p, ...rows]);
    await Promise.all(real.map(async (f, i) => {
      const key = rows[i].key;
      try {
        const { text, bytes } = await readFileForIngest(f);
        const item = await ingestText({ id: `EV-${Date.now().toString(36)}-${i}${Math.random().toString(36).slice(2, 5)}`, invId: inv.id, name: f.name, text, bytes, referenceSha256: rows[i].refInput || undefined, uploadedBy: s.settings.analystName, isDemo: false });
        if (item.parsedLines === 0) throw new Error('No timestamped events were found. Expected ISO-8601, syslog or epoch timestamps in JSON-lines, CSV, key=value or plain text logs.');
        const dup = ev.find((e) => e.sha256 === item.sha256);
        setStaged((p) => p.map((r) => (r.key === key ? { ...r, state: 'ready', item, dup: dup?.name } : r)));
      } catch (e) {
        setStaged((p) => p.map((r) => (r.key === key ? { ...r, state: 'error', error: e instanceof Error ? e.message : String(e) } : r)));
      }
    }));
  }, [inv, ev, s.settings.analystName]);

  const patchStaged = (key: string, fn: (r: Staged) => Staged) => setStaged((p) => p.map((r) => (r.key === key ? fn(r) : r)));
  const setStagedSource = (key: string, kind: SourceKind) => patchStaged(key, (r) => {
    if (!r.item) return r;
    const host = r.item.sourceName.includes(' · ') ? r.item.sourceName.split(' · ')[1] : undefined;
    return { ...r, item: { ...r.item, sourceKind: kind, sourceName: host ? `${SOURCE_LABEL[kind]} · ${host}` : SOURCE_LABEL[kind], sourceConfidence: 'high', sourceReasons: ['assigned manually by analyst'] } };
  });
  const setStagedRef = (key: string, v: string) => patchStaged(key, (r) => {
    const t = v.trim().toLowerCase();
    return { ...r, refInput: v, item: r.item ? { ...r.item, referenceSha256: isSha256(t) ? t : undefined, integrity: isSha256(t) ? (t === r.item.sha256 ? 'verified' : 'mismatch') : 'recorded' } : r.item };
  });
  const ready = staged.filter((r) => r.state === 'ready' && r.item && !r.dup);
  const commit = () => { addEvidence(ready.map((r) => r.item!)); setStaged([]); toast('ok', `Added ${ready.length} file${ready.length > 1 ? 's' : ''} to ${inv!.id}`); setSel('all'); };

  if (!inv) return <NoCase />;
  const current = sel === 'all' ? null : ev.find((e) => e.id === sel) ?? null;

  return (
    <>
      <PageHeader title="Evidence Explorer" sub={<>Upload logs, identify their source, inspect events and verify integrity for <Mono className="text-slate-300">{inv.id}</Mono>.</>} />

      <Panel title="Add evidence" eyebrow="Upload" className="mb-5">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void stageFiles([...e.dataTransfer.files]); }}
          className={cx('flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center transition', drag ? 'border-cyan-echo bg-cyan-echo/5' : 'border-white/15')}>
          <UploadCloud size={28} className="text-cyan-echo" />
          <div><p className="text-sm text-white">Drag log files here, or</p>
            <Btn className="mt-2" variant="primary" onClick={() => fileInput.current?.click()}>Choose files</Btn>
            <input ref={fileInput} data-testid="evidence-file-input" type="file" multiple hidden accept=".log,.txt,.csv,.json,.jsonl,.ndjson,.sha256,.sha256sum,text/*" aria-label="Upload log files"
              onChange={(e) => { void stageFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
          </div>
          <p className="max-w-xl text-xs text-slate-500">JSON-lines, CSV (with header), key=value / syslog-style and plain text with timestamps · up to 5 MB each. Add a <Mono>file.log.sha256</Mono> alongside a file to supply its reference hash. Files are parsed in your browser and are not uploaded anywhere.</p>
        </div>

        {staged.length > 0 && (
          <div className="mt-5 space-y-3">
            {staged.map((r) => (
              <div key={r.key} className={cx('rounded-xl border p-4', r.state === 'error' ? 'border-rose-500/30 bg-rose-500/5' : r.dup ? 'border-amber-400/30 bg-amber-400/5' : 'border-white/10')}>
                <div className="flex flex-wrap items-center gap-3">
                  <FileText size={16} className="text-slate-400" /><span className="min-w-0 flex-1 truncate text-sm text-white">{r.name}</span>
                  {r.state === 'parsing' && <span className="text-xs text-slate-400" role="status">Parsing & hashing…</span>}
                  {r.state === 'ready' && r.item && <span className="text-xs text-slate-400">{r.item.parsedLines} event{r.item.parsedLines === 1 ? '' : 's'} · {r.item.format} · {fmtBytes(r.item.size)}</span>}
                  <button type="button" aria-label={`Discard ${r.name}`} onClick={() => setStaged((p) => p.filter((x) => x.key !== r.key))} className="text-slate-500 hover:text-white"><X size={16} /></button>
                </div>
                {r.state === 'error' && <p role="alert" className="mt-2 flex gap-2 text-sm text-rose-300"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{r.error}</p>}
                {r.dup && <p role="alert" className="mt-2 text-sm text-amber-300">Identical to “{r.dup}” already in this investigation (same SHA-256). It will not be added again.</p>}
                {r.state === 'ready' && r.item && !r.dup && (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div>
                      <Select label={`Detected source · ${r.item.sourceConfidence} confidence`} value={r.item.sourceKind} onChange={(e) => setStagedSource(r.key, e.target.value as SourceKind)}>
                        {(Object.keys(SOURCE_LABEL) as SourceKind[]).map((k) => <option key={k} value={k}>{SOURCE_LABEL[k]}</option>)}</Select>
                      <p className="mt-1 text-[11px] text-slate-500">Because: {r.item.sourceReasons.join('; ')}</p>
                    </div>
                    <div>
                      <Input label="Reference SHA-256 (optional)" value={r.refInput} onChange={(e) => setStagedRef(r.key, e.target.value)} placeholder="Paste the hash from the system owner / SIEM" className="font-mono text-xs" />
                      <p className="mt-1 flex items-center gap-2 text-[11px] text-slate-500"><IntegrityBadge s={r.item.integrity} />{r.refInput && !isSha256(r.refInput) && <span className="text-amber-300">Not a 64-character hex hash. Ignored.</span>}</p>
                    </div>
                    <p className="font-mono text-[11px] text-slate-500 md:col-span-2">SHA-256 {r.item.sha256}</p>
                    {r.item.anomalies.length > 0 && <ul className="md:col-span-2 space-y-1 text-xs text-amber-300">{r.item.anomalies.map((a) => <li key={a} className="flex gap-2"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{a}</li>)}</ul>}
                  </div>
                )}
              </div>
            ))}
            <div className="flex justify-end gap-2"><Btn onClick={() => setStaged([])}>Discard all</Btn>
              <Btn variant="primary" disabled={!ready.length || staged.some((r) => r.state === 'parsing')} onClick={commit}>Add {ready.length || ''} file{ready.length === 1 ? '' : 's'} to {inv.id}</Btn></div>
          </div>
        )}
      </Panel>

      {ev.length === 0 ? (
        <EmptyState icon={<FileSearch size={22} />} title="No evidence in this investigation" body="Upload at least two log files from different systems to enable cross-source analysis." />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[300px_1fr]">
          <Panel title="Evidence" eyebrow={`${ev.length} file${ev.length > 1 ? 's' : ''}`} pad={false} className="h-fit">
            <ul className="p-2" aria-label="Evidence files">
              {[{ id: 'all', name: 'All evidence', sub: `${ev.reduce((n, e) => n + e.parsedLines, 0)} events` }, ...ev.map((e) => ({ id: e.id, name: e.name, sub: SOURCE_LABEL[e.sourceKind] }))].map((r) => {
                const e = ev.find((x) => x.id === r.id);
                return (
                  <li key={r.id}><button type="button" onClick={() => { setSel(r.id); setEventId(undefined); }} aria-current={sel === r.id}
                    className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left', sel === r.id ? 'bg-cyan-echo/10' : 'hover:bg-white/5')}>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm text-white">{r.name}</span><span className="block truncate text-xs text-slate-500">{r.sub}</span></span>
                    {e && <IntegrityBadge s={e.integrity} />}
                  </button></li>
                );
              })}
            </ul>
          </Panel>

          <div className="min-w-0">
            <div role="tablist" aria-label="Inspector" className="mb-4 flex gap-1 border-b border-white/10">
              {(['events', 'details', 'raw'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)}
                  className={cx('-mb-px border-b-2 px-4 py-2 text-sm capitalize', tab === t ? 'border-cyan-echo text-white' : 'border-transparent text-slate-400 hover:text-white')}>{t === 'events' ? 'Events' : t === 'details' ? 'Details & integrity' : 'Raw log'}</button>
              ))}
            </div>
            {tab === 'events' && <Events files={current ? [current] : ev} eventId={eventId} setEventId={setEventId} analysisClusters={analysis.clusters} tz={s.settings.tz} />}
            {tab === 'details' && (current ? <Details ev={current} /> : <AllDetails ev={ev} onSelect={(id) => setSel(id)} />)}
            {tab === 'raw' && (current ? <Raw ev={current} highlight={eventId} /> : <EmptyState icon={<FileText size={20} />} title="Select a file" body="Choose one evidence file on the left to view its raw content." />)}
          </div>
        </div>
      )}
    </>
  );
}

/* -------------------- events -------------------- */
function Events({ files, eventId, setEventId, analysisClusters, tz }: { files: EvidenceItem[]; eventId?: string; setEventId: (id?: string) => void; analysisClusters: ReturnType<typeof useCase>['analysis']['clusters']; tz: 'utc' | 'local' }) {
  const [q, setQ] = useState(''), [claim, setClaim] = useState<ClaimKind | 'any' | 'none'>('any'), [flag, setFlag] = useState(false), [desc, setDesc] = useState(false), [limit, setLimit] = useState(100);
  const [host, setHost] = useState('any'), [actor, setActor] = useState('any'), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const flagged = useMemo(() => {
    const f = new Set<string>();
    analysisClusters.forEach((c) => { c.contradictions.forEach((x) => { f.add(x.a.eventId); f.add(x.b.eventId); }); });
    return f;
  }, [analysisClusters]);
  const all = useMemo(() => files.flatMap((f) => f.events.map((e) => ({ e, f }))), [files]);
  const claims = useMemo(() => [...new Set(all.map((x) => x.e.claim).filter(Boolean))] as ClaimKind[], [all]);
  const hosts = useMemo(() => [...new Set(all.map((x) => x.e.host).filter(Boolean))] as string[], [all]);
  const actors = useMemo(() => [...new Set(all.map((x) => x.e.actor).filter(Boolean))] as string[], [all]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const lo = from ? Date.parse(from + (from.length === 16 ? ':00Z' : 'Z')) : -Infinity, hi = to ? Date.parse(to + (to.length === 16 ? ':59Z' : 'Z')) : Infinity;
    return all.filter(({ e }) => (host === 'any' || e.host === host) && (actor === 'any' || e.actor === actor) && e.ts >= lo && e.ts <= hi &&
      (claim === 'any' || (claim === 'none' ? !e.claim : e.claim === claim)) && (!flag || flagged.has(e.id) || e.level !== 'info') &&
      (!t || `${e.message} ${e.raw} ${e.actor ?? ''} ${e.ip ?? ''} ${e.host ?? ''} ${e.session ?? ''} ${e.record ?? ''}`.toLowerCase().includes(t)))
      .sort((a, b) => (desc ? b.e.ts - a.e.ts : a.e.ts - b.e.ts));
  }, [all, q, claim, flag, desc, flagged, host, actor, from, to]);
  const selected = all.find((x) => x.e.id === eventId);

  return (
    <div className="grid gap-5 2xl:grid-cols-[1fr_340px]">
      <Panel pad={false} className="min-w-0">
        <div className="flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[180px] flex-1"><Input label="Search events" type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(100); }} placeholder="user, IP, record, text…" /></div>
          <div className="w-48"><Select label="Event type" value={claim} onChange={(e) => { setClaim(e.target.value as typeof claim); setLimit(100); }}>
            <option value="any">All events</option>{claims.map((c) => <option key={c} value={c}>{CLAIM_LABEL[c]}</option>)}<option value="none">Unclassified</option></Select></div>
          <Chip active={flag} onClick={() => setFlag(!flag)}>Flagged only</Chip>
          <Chip active={desc} onClick={() => setDesc(!desc)}>{desc ? 'Newest first' : 'Oldest first'}</Chip>
        </div>
        <div className="grid gap-3 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="Host" value={host} onChange={(e) => { setHost(e.target.value); setLimit(100); }}><option value="any">Any host</option>{hosts.map((h) => <option key={h} value={h}>{h}</option>)}</Select>
          <Select label="Actor" value={actor} onChange={(e) => { setActor(e.target.value); setLimit(100); }}><option value="any">Any actor</option>{actors.map((h) => <option key={h} value={h}>{h}</option>)}</Select>
          <Input label="From (UTC)" type="datetime-local" value={from} onChange={(e) => { setFrom(e.target.value); setLimit(100); }} />
          <Input label="To (UTC)" type="datetime-local" value={to} onChange={(e) => { setTo(e.target.value); setLimit(100); }} />
        </div>
        <p className="px-4 pb-2 text-xs text-slate-500" role="status">{rows.length} of {all.length} events</p>
        {rows.length === 0 ? <div className="p-4"><EmptyState icon={<FileSearch size={20} />} title="No events match" body="Adjust the search or filters." action={<Btn onClick={() => { setQ(''); setClaim('any'); setFlag(false); setHost('any'); setActor('any'); setFrom(''); setTo(''); }}>Clear filters</Btn>} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-y border-white/10 font-mono text-[10px] uppercase tracking-widest text-slate-500"><tr><th className="px-4 py-2">Time {tz === 'utc' ? '(UTC)' : '(local)'}</th><th className="px-2">Host</th><th className="px-2">Actor</th><th className="px-2">Event</th></tr></thead>
              <tbody>
                {rows.slice(0, limit).map(({ e, f }) => (
                  <tr key={e.id} onClick={() => setEventId(e.id)} tabIndex={0} aria-selected={e.id === eventId} onKeyDown={(ev) => { if (ev.key === 'Enter') setEventId(e.id); }}
                    className={cx('cursor-pointer border-b border-white/5 hover:bg-white/[0.04] focus:bg-white/[0.06] focus:outline-none', e.id === eventId && 'bg-cyan-echo/10')}>
                    <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-300">{fmtTime(e.ts, tz, true)}{files.length > 1 && <span className="block text-[10px] text-slate-600">{f.name}</span>}</td>
                    <td className="px-2 text-xs text-slate-400">{e.host ?? '–'}</td><td className="px-2 text-xs text-slate-400">{e.actor ?? '–'}</td>
                    <td className="px-2 py-2"><span className="text-slate-200">{e.message}</span>
                      {(flagged.has(e.id) || e.level !== 'info') && <Badge tone={e.level === 'alert' ? 'rose' : 'amber'} className="ml-2"><AlertTriangle size={10} />flagged</Badge>}
                      {e.claim && <Badge tone="slate" className="ml-2">{CLAIM_LABEL[e.claim]}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > limit && <div className="p-3 text-center"><Btn size="sm" onClick={() => setLimit(limit + 200)}>Show more ({rows.length - limit} remaining)</Btn></div>}
          </div>
        )}
      </Panel>
      <EventDetail sel={selected} clusters={analysisClusters} onClose={() => setEventId(undefined)} />
    </div>
  );
}

function EventDetail({ sel, clusters, onClose }: { sel?: { e: LogEvent; f: EvidenceItem }; clusters: ReturnType<typeof useCase>['analysis']['clusters']; onClose: () => void }) {
  if (!sel) return <Panel title="Event details" eyebrow="Inspector"><p className="text-sm text-slate-500">Select an event to inspect its timestamp, fields and findings.</p></Panel>;
  const { e, f } = sel;
  const idx = f.events.findIndex((x) => x.id === e.id);
  const prev = idx > 0 ? f.events[idx - 1] : null;
  const cons = clusters.flatMap((c) => c.contradictions).filter((x) => x.a.eventId === e.id || x.b.eventId === e.id);
  const row = (k: string, v: React.ReactNode) => v ? <div className="grid grid-cols-[88px_1fr] gap-2 border-b border-white/5 py-1.5 text-xs"><dt className="text-slate-500">{k}</dt><dd className="break-all text-slate-200">{v}</dd></div> : null;
  return (
    <Panel title="Event details" eyebrow="Inspector" actions={<button type="button" aria-label="Close details" onClick={onClose} className="text-slate-500 hover:text-white"><X size={16} /></button>}>
      <dl>
        {row('Timestamp', <Mono>{fmtDateTime(e.ts, 'utc', true)}</Mono>)}
        {row('Local', <Mono>{fmtDateTime(e.ts, 'local', true).replace(' UTC', '')}</Mono>)}
        {row('As logged', <Mono>{e.tsRaw}</Mono>)}
        {e.tsAssumedUtc && row('Warning', <span className="text-amber-300">No timezone in log; UTC assumed</span>)}
        {row('Δ previous', prev ? fmtDelta(e.ts - prev.ts) + (e.ts < prev.ts ? ' (out of order)' : '') : 'first event')}
        {row('File / line', <>{f.name} : {e.line}</>)}
        {row('Source', f.sourceName)}{row('Host', e.host)}{row('Actor', e.actor)}{row('IP', e.ip)}{row('Session', e.session)}{row('Device', e.device)}{row('Record', e.record)}{row('Sequence', e.seq)}
        {row('Window ends', e.windowEnd ? fmtDateTime(e.windowEnd, 'utc', false) : null)}
        {row('Classified', e.claim ? CLAIM_LABEL[e.claim] : 'Not classified')}
        {row('File integrity', <IntegrityBadge s={f.integrity} />)}
      </dl>
      <p className="mb-1 mt-4 font-mono text-[10px] uppercase tracking-widest text-slate-500">Raw line</p>
      <pre className="dash-scroll max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-ink/80 p-3 font-mono text-[11px] text-slate-300">{e.raw}</pre>
      {cons.length > 0 && (
        <div className="mt-4 space-y-2"><p className="font-mono text-[10px] uppercase tracking-widest text-rose-300">Part of {cons.length} contradiction{cons.length > 1 ? 's' : ''}</p>
          {cons.map((c) => <p key={c.id} className="text-xs text-slate-300">{c.title}</p>)}
          <Btn size="sm" onClick={() => go('consistency')}>Open in Consistency Engine</Btn></div>
      )}
    </Panel>
  );
}

/* -------------------- details & integrity -------------------- */
function Details({ ev }: { ev: EvidenceItem }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [ref, setRef] = useState(ev.referenceSha256 ?? '');
  const [copied, setCopied] = useState(false);
  useEffect(() => { setRef(ev.referenceSha256 ?? ''); setNote(''); }, [ev.id, ev.referenceSha256]);
  const verify = async () => {
    setBusy(true);
    try { const r = await verifyOne(ev.id); if (r) { setNote(r.note); toast(r.integrity === 'mismatch' ? 'error' : 'ok', r.integrity === 'mismatch' ? 'Integrity check FAILED' : 'Integrity check complete'); } }
    catch (e) { toast('error', e instanceof Error ? e.message : 'Verification failed'); }
    setBusy(false);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(ev.sha256); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast('error', 'Clipboard unavailable'); } };
  const refOk = isSha256(ref);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title={ev.name} eyebrow="File" actions={<><Btn size="sm" onClick={() => go('dna', ev.id)}>View Evidence DNA</Btn>{ev.isDemo ? <Badge tone="amber">Demo data</Badge> : <Btn size="sm" variant="danger" onClick={() => removeEvidence(ev.id)}><Trash2 size={14} />Remove</Btn>}</>}>
        <dl className="space-y-2 text-sm">
          {[['Size', fmtBytes(ev.size)], ['Format', ev.format.toUpperCase()], ['Lines / parsed', `${ev.lineCount} / ${ev.parsedLines}`], ['Ingested', fmtDateTime(ev.ingestedAt)], ['Uploaded by', ev.uploadedBy], ['Investigation', ev.invId]].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-white/5 pb-2"><dt className="text-slate-500">{k}</dt><dd className="text-right text-slate-200">{v}</dd></div>))}
        </dl>
        <div className="mt-4"><Select label={`Source identification · ${ev.sourceConfidence} confidence`} value={ev.sourceKind} onChange={(e) => reassignSource(ev.id, e.target.value as SourceKind)}>
          {(Object.keys(SOURCE_LABEL) as SourceKind[]).map((k) => <option key={k} value={k}>{SOURCE_LABEL[k]}</option>)}</Select>
          <p className="mt-1 text-[11px] text-slate-500">Because: {ev.sourceReasons.join('; ') || 'n/a'}. Reassigning updates the analysis and reliability weighting.</p></div>
        {ev.anomalies.length > 0 && <div className="mt-4"><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-amber-300">Anomalies in this file</p><ul className="space-y-1.5 text-xs text-amber-200">{ev.anomalies.map((a) => <li key={a} className="flex gap-2"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{a}</li>)}</ul></div>}
      </Panel>
      <Panel title="Integrity verification" eyebrow="SHA-256">
        <div className="flex items-center gap-3"><IntegrityBadge s={ev.integrity} /><span className="text-xs text-slate-500">{ev.verifiedAt ? `Last checked ${fmtDateTime(ev.verifiedAt)}` : ''}</span></div>
        <p className="mt-2 text-sm text-slate-400">{INTEGRITY[ev.integrity].long}.</p>
        <p className="mb-1 mt-4 font-mono text-[10px] uppercase tracking-widest text-slate-500">Recorded hash</p>
        <div className="flex items-start gap-2"><code className="min-w-0 flex-1 break-all rounded-lg bg-ink/80 p-2.5 font-mono text-[11px] text-cyan-echo">{ev.sha256}</code>
          <Btn size="sm" onClick={copy} aria-label="Copy SHA-256">{copied ? <Check size={14} /> : <Copy size={14} />}</Btn></div>
        <div className="mt-4 flex items-end gap-2"><div className="flex-1"><Input label="Reference SHA-256" value={ref} onChange={(e) => setRef(e.target.value)} className="font-mono text-xs" placeholder="64-character hex" /></div>
          <Btn disabled={!refOk} onClick={() => { setReferenceHash(ev.id, ref); toast('ok', 'Reference hash saved'); }}>Compare</Btn></div>
        {ref && !refOk && <p className="mt-1 text-[11px] text-amber-300">Must be 64 hex characters.</p>}
        {ev.referenceSha256 && <p className="mt-2 break-all font-mono text-[11px] text-slate-500">Reference: {ev.referenceSha256}</p>}
        <Btn className="mt-5" variant="primary" busy={busy} onClick={verify}><ShieldCheck size={15} />Re-verify now</Btn>
        {note && <p role="status" className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">{note}</p>}
        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">Re-verifying recomputes the hash of the stored copy. A reference hash taken independently (from the source system or a SIEM) is what proves the file is unchanged since collection.</p>
      </Panel>
    </div>
  );
}

function AllDetails({ ev, onSelect }: { ev: EvidenceItem[]; onSelect: (id: string) => void }) {
  return (
    <Panel title="All evidence" eyebrow="Summary" pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-y border-white/10 font-mono text-[10px] uppercase tracking-widest text-slate-500"><tr><th className="px-4 py-2">File</th><th>Source</th><th>Events</th><th>Integrity</th><th>Anomalies</th></tr></thead>
        <tbody>{ev.map((e) => (
          <tr key={e.id} className="cursor-pointer border-b border-white/5 hover:bg-white/[0.04]" onClick={() => onSelect(e.id)}>
            <td className="px-4 py-2.5 text-white">{e.name}</td><td className="text-slate-400">{SOURCE_LABEL[e.sourceKind]}</td><td className="text-slate-400">{e.parsedLines}</td><td><IntegrityBadge s={e.integrity} /></td><td className="text-slate-400">{e.anomalies.length || '–'}</td></tr>))}</tbody>
      </table></div>
    </Panel>
  );
}

function Raw({ ev, highlight }: { ev: EvidenceItem; highlight?: string }) {
  if (ev.content === undefined) return <EmptyState icon={<FileText size={20} />} title="Raw content not retained" body="This file was too large to keep in browser storage, so only its parsed events and hash are available." />;
  const lines = ev.content.split(/\r?\n/);
  const hl = ev.events.find((e) => e.id === highlight)?.line;
  return (
    <Panel pad={false}><pre className="dash-scroll max-h-[560px] overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-300">
      {lines.slice(0, 500).map((l, i) => <div key={i} className={cx('flex gap-4', hl === i + 1 && 'bg-cyan-echo/15')}><span className="w-8 shrink-0 select-none text-right text-slate-600">{i + 1}</span><span className="whitespace-pre-wrap break-all">{l}</span></div>)}
      {lines.length > 500 && <div className="mt-2 text-slate-500">… {lines.length - 500} more lines not shown</div>}
    </pre></Panel>
  );
}
