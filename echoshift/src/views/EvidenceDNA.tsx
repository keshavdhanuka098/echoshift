import { Check, Copy, Fingerprint, GitBranch, ShieldCheck, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Btn, EmptyState, PageHeader, Panel, Skeleton, cx } from '../components/dash/kit';
import { DnaGlyph, InfoNote } from '../components/dash/forensic';
import { HASH_LIMITS, correlatedEvidence, history, lineHashes, lineage, manifestHash, type Stage } from '../lib/forensics/evidenceDna';
import { fmtBytes, fmtDateTime } from '../lib/forensics/format';
import { sha256Bytes } from '../lib/forensics/parser';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { toast, verifyOne } from '../store/workspace';
import { NoCase, NoEvidence, useCase } from './common';
import { IntegrityBadge } from './EvidenceExplorer';

const STAGE_X = [90, 250, 410, 570];
const STAGE_TONE = { done: '#42B883', partial: '#EDBE6E', none: '#64748B' };

export default function EvidenceDNA({ route }: { route: WRoute }) {
  const { s, inv, ev, analysis, cfs } = useCase();
  const [sel, setSel] = useState<string | undefined>(route.p1);
  const [stage, setStage] = useState<Stage['id']>('collection');
  const [manifest, setManifest] = useState('');
  useEffect(() => { if (route.p1) setSel(route.p1); }, [route.p1]);
  useEffect(() => { let on = true; void manifestHash(ev).then((h) => on && setManifest(h)); return () => { on = false; }; }, [ev]);
  const cur = ev.find((e) => e.id === sel) ?? ev[0];
  const stages = useMemo(() => (cur ? lineage(cur, ev, analysis, cfs) : []), [cur, ev, analysis, cfs]);
  if (!inv) return <NoCase />;
  const head = <PageHeader title="Evidence DNA" sub="A unique, hash-derived identity for every evidence record: where it came from, what it connects to, whether it still matches, and how it moved through the investigation." />;
  if (!ev.length || !cur) return <>{head}<NoEvidence what="Evidence DNA" /></>;

  return (
    <>
      {head}
      <div className="mb-5 grid gap-5 xl:grid-cols-[320px_1fr]">
        <Panel title="Evidence set" eyebrow={`${ev.length} record${ev.length > 1 ? 's' : ''}`} pad={false} className="h-fit">
          <ul className="p-2" aria-label="Evidence records">
            {ev.map((e) => (
              <li key={e.id}><button type="button" onClick={() => { setSel(e.id); setStage('collection'); }} aria-current={cur.id === e.id}
                className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70', cur.id === e.id ? 'bg-cyan-echo/10' : 'hover:bg-white/5')}>
                <DnaGlyph hash={e.sha256} size={44} /><span className="min-w-0 flex-1"><span className="block truncate text-sm text-white">{e.name}</span><span className="block truncate font-mono text-[10px] text-slate-500">{e.sha256.slice(0, 16)}…</span></span><IntegrityBadge s={e.integrity} /></button></li>
            ))}
          </ul>
          <div className="border-t border-white/10 p-4"><p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Evidence manifest hash</p>
            {manifest ? <code className="mt-1 block break-all font-mono text-[10px] text-cyan-echo">{manifest}</code> : <Skeleton className="mt-1 h-8" />}
            <p className="mt-1 text-[11px] text-slate-500">SHA-256 over every file name and hash. Changes if any record is added, removed or altered.</p></div>
        </Panel>

        <div className="min-w-0 space-y-5">
          <Identity key={cur.id} ev={cur} />
          <Lineage ev={ev} cur={cur.id} stage={stage} onPick={(id, st) => { setSel(id); setStage(st); }} stages={stages} analysis={analysis} cfs={cfs} />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Correlated id={cur.id} />
        <History id={cur.id} />
      </div>
      <RecordHashes key={cur.id} id={cur.id} tz={s.settings.tz} />
    </>
  );
}

/* ---------------- identity + integrity ---------------- */
function Identity({ ev }: { ev: ReturnType<typeof useCase>['ev'][number] }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [local, setLocal] = useState<{ name: string; hash: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const first = Math.min(...ev.events.map((e) => e.ts)), last = Math.max(...ev.events.map((e) => e.ts));
  const verify = async () => { setBusy(true); try { const r = await verifyOne(ev.id); if (r) { setNote(r.note); toast(r.integrity === 'mismatch' ? 'error' : 'ok', r.integrity === 'mismatch' ? 'Integrity check failed' : 'Integrity check complete'); } } catch (e) { toast('error', e instanceof Error ? e.message : 'Verification failed'); } setBusy(false); };
  const checkFile = async (f?: File) => { if (!f) return; try { setLocal({ name: f.name, hash: await sha256Bytes(new Uint8Array(await f.arrayBuffer())) }); } catch (e) { toast('error', e instanceof Error ? e.message : 'Could not hash the file'); } };
  const copy = async () => { try { await navigator.clipboard.writeText(ev.sha256); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { toast('error', 'Clipboard unavailable'); } };
  const row = (k: string, v: React.ReactNode) => <div className="grid grid-cols-[110px_1fr] gap-2 border-b border-white/5 py-1.5 text-xs"><dt className="text-slate-500">{k}</dt><dd className="min-w-0 break-words text-slate-200">{v}</dd></div>;
  return (
    <Panel title={ev.name} eyebrow="Identity & provenance" actions={ev.isDemo ? <Badge tone="amber">Demo data</Badge> : undefined}>
      <div className="flex flex-col gap-5 md:flex-row">
        <div className="flex shrink-0 flex-col items-center gap-2"><DnaGlyph hash={ev.sha256} size={132} label={`Evidence DNA of ${ev.name}`} /><span className="font-mono text-[10px] text-slate-500">DNA {ev.sha256.slice(0, 8)}</span></div>
        <dl className="min-w-0 flex-1">
          {row('Source', <>{ev.sourceName} <span className="text-slate-500">· {ev.sourceConfidence} confidence</span></>)}
          {row('Why identified', ev.sourceReasons.join('; ') || 'n/a')}
          {row('First event', <span className="font-mono">{fmtDateTime(first, 'utc', true)}</span>)}{row('Last event', <span className="font-mono">{fmtDateTime(last, 'utc', true)}</span>)}
          {row('Ingested', <span className="font-mono">{fmtDateTime(ev.ingestedAt)}</span>)}
          {row('Provenance', ev.isDemo ? 'Seeded demo record (no real chain of custody)' : `Supplied by ${ev.uploadedBy}. No evidence of earlier custody is held here.`)}
          {row('Size / format', `${fmtBytes(ev.size)} · ${ev.format.toUpperCase()} · ${ev.parsedLines}/${ev.lineCount} lines parsed`)}
          {row('SHA-256', <span className="flex items-start gap-2"><code className="break-all font-mono text-[11px] text-cyan-echo">{ev.sha256}</code><button type="button" onClick={copy} aria-label="Copy SHA-256" className="shrink-0 text-slate-400 hover:text-white">{copied ? <Check size={14} /> : <Copy size={14} />}</button></span>)}
        </dl>
      </div>

      <div className="mt-5 grid gap-4 border-t border-white/10 pt-4 md:grid-cols-2">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Integrity verification</p>
          <div className="mt-2 flex flex-wrap items-center gap-3"><IntegrityBadge s={ev.integrity} />{ev.verifiedAt && <span className="text-[11px] text-slate-500">checked {fmtDateTime(ev.verifiedAt)}</span>}</div>
          {ev.referenceSha256 && <p className="mt-2 break-all font-mono text-[10px] text-slate-500">Reference {ev.referenceSha256}</p>}
          <Btn className="mt-3" variant="primary" busy={busy} onClick={verify}><ShieldCheck size={15} />Re-hash stored copy</Btn>
          {note && <p role="status" className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">{note}</p>}
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Check another copy of this file</p>
          <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void checkFile(e.dataTransfer.files[0]); }}
            className={cx('mt-2 rounded-xl border border-dashed p-4 text-center text-xs', drag ? 'border-cyan-echo bg-cyan-echo/5' : 'border-white/15')}>
            <Btn size="sm" onClick={() => input.current?.click()}><Upload size={14} />Choose file</Btn><input ref={input} type="file" hidden aria-label="Choose a file to hash" onChange={(e) => { void checkFile(e.target.files?.[0]); e.target.value = ''; }} />
            <p className="mt-2 text-slate-500">Hashed in your browser. Nothing is uploaded.</p></div>
          {local && <p role="status" className={cx('mt-2 rounded-lg border p-3 text-xs', local.hash === ev.sha256 ? 'border-emerald-400/30 bg-emerald-400/5 text-emerald-200' : 'border-rose-500/30 bg-rose-500/5 text-rose-200')}>
            <b>{local.name}</b> {local.hash === ev.sha256 ? 'is byte-for-byte identical to this record.' : 'is NOT identical to this record.'}<code className="mt-1 block break-all font-mono text-[10px] opacity-80">{local.hash}</code></p>}
        </div>
      </div>
      <div className="mt-4"><InfoNote tone="warn" icon={<Fingerprint size={14} className="mt-0.5 shrink-0" />}>{HASH_LIMITS}</InfoNote></div>
    </Panel>
  );
}

/* ---------------- lineage ---------------- */
function Lineage({ ev, cur, stage, onPick, stages, analysis, cfs }: { ev: ReturnType<typeof useCase>['ev']; cur: string; stage: Stage['id']; onPick: (id: string, st: Stage['id']) => void; stages: Stage[]; analysis: ReturnType<typeof useCase>['analysis']; cfs: ReturnType<typeof useCase>['cfs'] }) {
  const all = useMemo(() => ev.map((e) => ({ e, st: e.id === cur ? stages : lineage(e, ev, analysis, cfs) })), [ev, cur, stages, analysis, cfs]);
  const H = 56 + ev.length * 52;
  const Y = (i: number) => 64 + i * 52;
  const links = ev.flatMap((e, i) => correlatedEvidence(e.id, ev, analysis).filter((c) => ev.findIndex((x) => x.id === c.evidenceId) > i && (c.conflicts || c.agreements)).map((c) => ({ i, j: ev.findIndex((x) => x.id === c.evidenceId), bad: c.conflicts > 0 })));
  const active = stages.find((s) => s.id === stage)!;
  return (
    <Panel title="Evidence lineage" eyebrow="Collection → normalisation → correlation → investigation" actions={<GitBranch size={16} className="text-slate-500" aria-hidden />}>
      <svg viewBox={`0 0 660 ${H}`} role="group" aria-label="Lineage of every evidence record through four stages" className="h-auto w-full">
        {['Collection', 'Normalisation', 'Correlation', 'Investigation'].map((t, k) => <text key={t} x={STAGE_X[k]} y="20" textAnchor="middle" fontSize="10" fill="#94A3B8" fontWeight="600">{t}</text>)}
        {links.map((l, k) => <path key={k} d={`M ${STAGE_X[2]} ${Y(l.i)} C ${STAGE_X[2] + 60} ${Y(l.i)}, ${STAGE_X[2] + 60} ${Y(l.j)}, ${STAGE_X[2]} ${Y(l.j)}`} fill="none" stroke={l.bad ? '#EA8585' : '#42B883'} strokeOpacity=".55" strokeWidth="1.5" strokeDasharray={l.bad ? '4 3' : undefined} />)}
        {all.map(({ e, st }, i) => (
          <g key={e.id} opacity={e.id === cur ? 1 : 0.55}>
            <text x="2" y={Y(i) + 3} fontSize="9" fill={e.id === cur ? '#fff' : '#64748B'}>{e.name.length > 13 ? e.name.slice(0, 12) + '…' : e.name}</text>
            {st.map((s, k) => (
              <g key={s.id}>
                {k > 0 && <line x1={STAGE_X[k - 1] + 12} x2={STAGE_X[k] - 12} y1={Y(i)} y2={Y(i)} stroke="rgba(255,255,255,.15)" />}
                <g tabIndex={0} role="button" aria-label={`${e.name}, ${s.title}: ${s.status}`} aria-pressed={e.id === cur && stage === s.id} onClick={() => onPick(e.id, s.id)} onKeyDown={(k2) => { if (k2.key === 'Enter' || k2.key === ' ') { k2.preventDefault(); onPick(e.id, s.id); } }} className="cursor-pointer focus:outline-none">
                  <circle cx={STAGE_X[k]} cy={Y(i)} r={e.id === cur && stage === s.id ? 12 : 9} fill="#0B1118" stroke={STAGE_TONE[s.status]} strokeWidth="2.5" className="transition-all duration-300 motion-reduce:transition-none" />
                  {s.status === 'done' && <circle cx={STAGE_X[k]} cy={Y(i)} r="3.5" fill={STAGE_TONE.done} />}
                  {s.status === 'partial' && <circle cx={STAGE_X[k]} cy={Y(i)} r="3.5" fill={STAGE_TONE.partial} />}
                  <title>{e.name} · {s.title} · {s.status}</title></g>
              </g>))}
          </g>))}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-[10px] text-slate-500"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" />complete</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" />partial / caveat</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-500" />not reached</span><span>Curves join files that contradict (red dashed) or agree (green) at the correlation stage.</span></div>
      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4" role="region" aria-live="polite" aria-label={`${active.title} details`}>
        <p className="text-sm font-medium text-white">{ev.find((e) => e.id === cur)?.name} · {active.title}</p>
        <dl className="mt-2 grid gap-x-6 sm:grid-cols-2">{active.facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-white/5 py-1.5 text-xs"><dt className="text-slate-500">{k}</dt><dd className="break-words text-right text-slate-200">{v}</dd></div>)}</dl>
        {active.caveat && <p className="mt-2 text-xs text-amber-300">{active.caveat}</p>}
      </div>
    </Panel>
  );
}

function Correlated({ id }: { id: string }) {
  const { ev, analysis } = useCase();
  const list = correlatedEvidence(id, ev, analysis);
  return (
    <Panel title="Correlated evidence" eyebrow="What this record connects to">
      {list.length === 0 ? <EmptyState icon={<GitBranch size={20} />} title="No correlations" body="This record shares no user, session, record or time-window activity with another file in the case." /> : (
        <ul className="space-y-2">{list.map((c) => (
          <li key={c.evidenceId}><button type="button" onClick={() => go('dna', c.evidenceId)} className="w-full rounded-xl border border-white/10 p-3 text-left hover:border-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70">
            <span className="flex items-center justify-between gap-2"><span className="text-sm text-white">{c.name}</span><span className="flex gap-1.5">{c.conflicts > 0 && <Badge tone="rose">{c.conflicts} conflict{c.conflicts > 1 ? 's' : ''}</Badge>}{c.agreements > 0 && <Badge tone="emerald">{c.agreements} agree</Badge>}</span></span>
            <span className="mt-1 block text-[11px] text-slate-500">{c.via.slice(0, 4).join(' · ')}</span></button></li>))}</ul>
      )}
    </Panel>
  );
}
function History({ id }: { id: string }) {
  const { s, ev } = useCase();
  const e = ev.find((x) => x.id === id)!;
  const h = history(e, s.custody[id]);
  return (
    <Panel title="Modification history" eyebrow="Where available">
      <ol className="space-y-3 border-l border-white/10 pl-4">{h.map((x, i) => (
        <li key={i} className="relative text-xs"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-cyan-echo" /><p className="font-mono text-[10px] text-slate-500">{fmtDateTime(x.at)}</p><p className="text-slate-200"><b>{x.label}.</b> {x.detail}</p></li>))}</ol>
      <p className="mt-4 text-[11px] leading-relaxed text-slate-500">Evidence content is never edited here. Only metadata changes (verification, reference hash, source label) are recorded, and only from this browser. History from before ingestion, or from other systems, is not available.</p>
    </Panel>
  );
}

function RecordHashes({ id, tz }: { id: string; tz: 'utc' | 'local' }) {
  const { ev } = useCase();
  const e = ev.find((x) => x.id === id)!;
  const [h, setH] = useState<Record<string, string> | null>(null);
  const [limit, setLimit] = useState(20);
  useEffect(() => { let on = true; setH(null); void lineHashes(e).then((r) => on && setH(r)); return () => { on = false; }; }, [e]);
  return (
    <Panel title="Record-level hashes" eyebrow="SHA-256 of each raw log line" className="mt-5" pad={false}>
      <p className="px-5 pb-3 text-xs text-slate-500">Computed now from the stored text. Useful for pointing at one exact record; like the file hash, it shows identity of bytes, not authenticity.{e.events.length > 300 && ' Showing the first 300 lines.'}</p>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs">
        <thead className="border-y border-white/10 font-mono text-[10px] uppercase tracking-widest text-slate-500"><tr><th className="px-5 py-2">Line</th><th>Time ({tz === 'utc' ? 'UTC' : 'local'})</th><th>Record</th><th>SHA-256</th></tr></thead>
        <tbody>{e.events.slice(0, limit).map((v) => (
          <tr key={v.id} className="cursor-pointer border-b border-white/5 hover:bg-white/[0.04]" tabIndex={0} onClick={() => go('evidence', e.id, v.id)} onKeyDown={(k) => { if (k.key === 'Enter') go('evidence', e.id, v.id); }}>
            <td className="px-5 py-2 font-mono text-slate-400">{v.line}</td><td className="whitespace-nowrap font-mono text-slate-300">{new Date(v.ts).toISOString().slice(11, 23)}</td><td className="max-w-[280px] truncate pr-3 text-slate-200">{v.message}</td>
            <td className="font-mono text-[10px] text-cyan-echo">{h ? h[v.id]?.slice(0, 32) + '…' : <Skeleton className="h-3 w-40" />}</td></tr>))}</tbody>
      </table></div>
      {e.events.length > limit && <div className="p-3 text-center"><Btn size="sm" onClick={() => setLimit(limit + 50)}>Show more ({e.events.length - limit} remaining)</Btn></div>}
    </Panel>
  );
}
