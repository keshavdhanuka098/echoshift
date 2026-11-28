import { AlertOctagon, CheckCircle2, Info, RefreshCw, ScanSearch, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Heatmap, Ring } from '../components/dash/charts';
import { Badge, Btn, Meter, Mono, PageHeader, Panel, SevBadge, cx } from '../components/dash/kit';
import { ASSUMPTION_KEYS, INDICATORS, type SourceRecord } from '../lib/forensics/consistency';
import { fmtDelta, fmtTime, pct } from '../lib/forensics/format';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import type { AssumptionKey, Assumptions } from '../lib/forensics/types';
import { rerunAnalysis, setAssumptions, toast } from '../store/workspace';
import { IntegrityBadge } from './EvidenceExplorer';
import { ClusterPicker, NoCase, NoComparable, NoEvidence, SourceIcon, pickCluster, useCase } from './common';

const BANNER = {
  consistent: { cls: 'border-emerald-400/30 bg-emerald-400/5', icon: <ShieldCheck className="text-emerald-400" size={26} />, tag: 'emerald' as const },
  inconsistent: { cls: 'border-amber-400/30 bg-amber-400/5', icon: <AlertOctagon className="text-amber-400" size={26} />, tag: 'amber' as const },
  suspicious: { cls: 'border-rose-500/40 bg-rose-500/5', icon: <ShieldAlert className="text-rose-400" size={26} />, tag: 'rose' as const },
};
const ASSUME_LABEL: Record<AssumptionKey, string> = {
  netSensorDrops: 'Network sensor reported capture drops during the window', authChainIntact: 'Authentication server log hash chain verified intact',
  authChainBroken: 'Authentication server log hash chain is broken / has gaps', appCacheFallback: 'Application has a local auth-cache fallback enabled',
  svcKeyAnomalous: 'Service-account key was used from an unexpected host',
};
const denies = (r: SourceRecord) => r.claim === 'auth_denied' || r.claim === 'session_absent';

export default function ConsistencyEngine({ route }: { route: WRoute }) {
  void route;
  const { s, inv, ev, analysis, cfs } = useCase();
  const [cid, setCid] = useState('');
  const [focus, setFocus] = useState<string | null>(null);
  if (!inv) return <NoCase />;
  if (!ev.length) return <><PageHeader title="Digital Reality Consistency Engine" /><NoEvidence what="The consistency analysis" /></>;
  const c = pickCluster(analysis, cid);
  const tz = s.settings.tz;
  const a: Assumptions = s.assumptions[inv.id] ?? {};

  const header = (
    <PageHeader title="Digital Reality Consistency Engine"
      sub="Compares what independent systems claim about the same activity. It reports contradictions and ranked explanations with uncertainty. It does not declare attacks."
      actions={<>
        <Btn onClick={() => { rerunAnalysis(); toast('ok', `Analysis re-run from ${ev.length} evidence files at ${fmtTime(Date.now(), tz)}`); }}><RefreshCw size={15} />Re-run analysis</Btn>
        <Btn onClick={() => go('reports')}>Open report</Btn></>} />
  );
  if (!c) return <>{header}<NoComparable /></>;

  const b = BANNER[c.verdict.level];
  const focusC = c.contradictions.find((x) => x.id === focus);
  const inFocus = (r: SourceRecord) => !focusC || focusC.a.key === r.key || focusC.b.key === r.key;
  const top = c.hypotheses[0], second = c.hypotheses[1];
  const dominant = top.prob - second.prob >= 0.15;
  const nameOf = (id: string) => ev.find((e) => e.id === id)?.sourceName.split(' · ')[0] ?? id;

  const toggle = (k: AssumptionKey) => {
    const next: Assumptions = { ...a, [k]: !a[k] };
    if (!a[k] && k === 'authChainIntact') next.authChainBroken = false;
    if (!a[k] && k === 'authChainBroken') next.authChainIntact = false;
    setAssumptions(inv.id, next);
  };

  return (
    <>
      {header}
      <div className="mb-5"><ClusterPicker analysis={analysis} value={c.id} onChange={(v) => { setCid(v); setFocus(null); }} /></div>

      {/* verdict */}
      <div role="status" className={cx('mb-6 flex gap-4 rounded-2xl border p-5', b.cls)}>
        <div className="shrink-0">{b.icon}</div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={b.tag}>{c.verdict.level}</Badge><span className="text-xs text-slate-500">Subject: <Mono className="text-slate-300">{c.subject}</Mono> · {fmtTime(c.start, tz)}–{fmtTime(c.end, tz)}{tz === 'utc' ? ' UTC' : ''}</span>
            {cfs.length > 0 && <Badge tone="rose"><ShieldAlert size={11} />{cfs.length} analyst-confirmed finding{cfs.length > 1 ? 's' : ''}</Badge>}</div>
          <h2 className="mt-2 text-lg font-semibold text-white">{c.verdict.headline}</h2>
          <p className="mt-1 max-w-4xl text-sm leading-relaxed text-slate-300">{c.verdict.detail}</p>
          <p className="mt-2 text-xs text-slate-500">The engine never labels an inconsistency a confirmed attack. Confirmation is a separate analyst action that requires a rationale and at least two evidence files (Incident Timeline).</p>
        </div>
      </div>

      {/* source records */}
      <Panel title="What each system claims" eyebrow="Individual source records" className="mb-6">
        <ul className={cx('grid gap-4', c.cards.length >= 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : c.cards.length === 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2')}>
          {c.cards.map((r) => {
            const evi = ev.find((e) => e.id === r.evidenceId)!;
            const deny = denies(r);
            const nCons = c.contradictions.filter((x) => x.a.key === r.key || x.b.key === r.key).length;
            return (
              <li key={r.key} className={cx('rounded-xl border p-4 transition', deny ? 'border-amber-400/30 bg-amber-400/[0.04]' : 'border-cyan-echo/25 bg-cyan-echo/[0.04]', !inFocus(r) && 'opacity-35', focusC && inFocus(r) && 'ring-2 ring-rose-400/70')}>
                <div className="flex items-center gap-2 text-slate-300"><SourceIcon kind={r.kind} className={deny ? 'text-amber-300' : 'text-cyan-echo'} /><span className="truncate text-xs font-medium">{r.sourceName}</span></div>
                <p className="mt-3 flex items-start gap-2 font-mono text-[15px] font-semibold leading-tight text-white">
                  {deny ? <XCircle size={18} className="mt-0.5 shrink-0 text-amber-300" aria-label="denies" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-cyan-echo" aria-label="affirms" />}{r.label}</p>
                <p className="mt-2 line-clamp-2 text-xs text-slate-400">“{r.excerpt}”</p>
                <p className="mt-2 font-mono text-[11px] text-slate-500">{fmtTime(r.ts, tz, true)}{r.windowEnd ? ` → ${fmtTime(r.windowEnd, tz)}` : ''}</p>
                <div className="mt-3"><div className="mb-1 flex justify-between text-[11px] text-slate-500"><span>Source reliability</span><span className="font-mono text-slate-300">{pct(r.reliability.value)}</span></div><Meter value={r.reliability.value} tone={deny ? 'amber' : 'cyan'} label={`Reliability of ${r.sourceName}`} /></div>
                <div className="mt-3 flex flex-wrap items-center gap-2"><IntegrityBadge s={evi.integrity} />{nCons > 0 && <Badge tone="rose">{nCons} conflict{nCons > 1 ? 's' : ''}</Badge>}</div>
                <button type="button" onClick={() => go('evidence', evi.id, r.eventId)} className="mt-3 text-xs text-cyan-echo hover:underline">Inspect record →</button>
              </li>
            );
          })}
        </ul>
      </Panel>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Contradiction detection" eyebrow={`${c.contradictions.length} found`} className="lg:col-span-2">
          {c.contradictions.length === 0 ? <p className="text-sm text-slate-400">No contradictions among the sources compared.</p> : (
            <ul className="space-y-3">
              {c.contradictions.map((x) => (
                <li key={x.id}><button type="button" onClick={() => setFocus(focus === x.id ? null : x.id)} aria-pressed={focus === x.id}
                  className={cx('w-full rounded-xl border p-4 text-left transition', focus === x.id ? 'border-rose-400/60 bg-rose-500/5' : 'border-white/10 hover:border-white/25')}>
                  <div className="flex flex-wrap items-center gap-2"><SevBadge s={x.severity} /><span className="text-sm font-medium text-white">{x.title}</span><span className="ml-auto font-mono text-[11px] text-slate-500">Δ {fmtDelta(x.deltaMs)}</span></div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span className="rounded bg-white/5 px-2 py-1 text-slate-200">{nameOf(x.a.evidenceId)}: <b>{x.a.label}</b></span><span className="text-rose-300">≠</span><span className="rounded bg-white/5 px-2 py-1 text-slate-200">{nameOf(x.b.evidenceId)}: <b>{x.b.label}</b></span></div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{x.explanation}</p>
                </button></li>
              ))}
            </ul>
          )}
          {c.contradictions.length > 0 && <p className="mt-3 text-[11px] text-slate-500">Select a contradiction to highlight the records involved above.</p>}
        </Panel>

        <div className="space-y-6">
          <Panel title="Consistency score" eyebrow="Correlation result">
            <div className="flex justify-center"><Ring value={c.score} label="consistent" color={c.score === null ? '#64748B' : c.score >= 70 ? '#42B883' : c.score >= 45 ? '#E6A23C' : '#E05252'} /></div>
            <p className="mt-3 text-center text-xs text-slate-500">Reliability-weighted share of agreeing vs conflicting source pairs.</p>
          </Panel>
          <Panel title="Source reliability" eyebrow="Weighting">
            <ul className="space-y-3">
              {c.sourceIds.map((id) => {
                const e = ev.find((x) => x.id === id)!, r = analysis.reliability[id];
                return (<li key={id}><div className="flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 text-slate-300"><SourceIcon kind={e.sourceKind} size={14} />{nameOf(id)}</span><span className="font-mono text-slate-200">{pct(r.value)}</span></div>
                  <div className="mt-1"><Meter value={r.value} tone="violet" label={`Reliability of ${nameOf(id)}`} /></div>
                  <p className="mt-1 text-[10px] leading-snug text-slate-500">{r.notes.join(' · ')}</p></li>);
              })}
            </ul>
          </Panel>
        </div>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Correlation matrix" eyebrow="Source ↔ source agreement">
          {(() => {
            const ids = c.sourceIds;
            const cells = ids.map((x, i) => ids.map((y, j) => {
              if (i === j) return 1;
              const m = c.matrix.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x));
              return m?.score ?? null;
            }));
            return <Heatmap rows={ids.map(nameOf)} cols={ids.map(nameOf)} cells={cells} ariaLabel="Correlation matrix between sources" />;
          })()}
          <h3 className="mb-2 mt-5 text-xs font-medium text-slate-400">Agreements found</h3>
          {c.relations.length === 0 ? <p className="text-xs text-slate-500">No agreeing pairs.</p> : <ul className="space-y-2">{c.relations.map((r) => <li key={r.id} className="flex gap-2 text-xs text-slate-300"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" /><span><b className="text-white">{r.title}.</b> {r.explanation}</span></li>)}</ul>}
        </Panel>

        <Panel title="Weight of evidence" eyebrow="Supporting vs contradicting">
          <div className="mb-4">
            <div className="flex h-3 overflow-hidden rounded-sm bg-white/10" role="img" aria-label={`Supporting weight ${c.affirmWeight.toFixed(2)}, contradicting weight ${c.denyWeight.toFixed(2)}`}>
              <div className="bg-cyan-echo" style={{ width: `${(c.affirmWeight / (c.affirmWeight + c.denyWeight || 1)) * 100}%` }} /><div className="bg-amber-400" style={{ flex: 1 }} />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[11px] text-slate-400"><span>supports activity: {c.affirmWeight.toFixed(2)}</span><span>contradicts: {c.denyWeight.toFixed(2)}</span></div>
            <p className="mt-2 text-[11px] text-slate-500">Sum of source reliabilities on each side. It is a weighting aid, not a vote: records that deny rarely prove absence.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><h3 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-cyan-echo"><CheckCircle2 size={14} />Supporting evidence <span className="text-slate-500">(activity occurred)</span></h3>
              <ul className="space-y-2">{c.affirming.length ? c.affirming.map((r) => <li key={r.key} className="rounded-lg border border-white/10 p-2.5 text-xs"><b className="font-mono text-white">{r.label}</b><span className="block text-slate-400">{nameOf(r.evidenceId)} · {fmtTime(r.ts, tz, true)}</span><span className="text-slate-500">weight {pct(r.reliability.value)}</span></li>) : <li className="text-xs text-slate-500">None</li>}</ul></div>
            <div><h3 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-amber-300"><XCircle size={14} />Contradicting evidence <span className="text-slate-500">(not corroborated)</span></h3>
              <ul className="space-y-2">{c.denying.length ? c.denying.map((r) => <li key={r.key} className="rounded-lg border border-white/10 p-2.5 text-xs"><b className="font-mono text-white">{r.label}</b><span className="block text-slate-400">{nameOf(r.evidenceId)} · {fmtTime(r.ts, tz, true)}</span><span className="text-slate-500">weight {pct(r.reliability.value)}</span></li>) : <li className="text-xs text-slate-500">None</li>}
                {c.missing.map((m) => <li key={m.id} className="rounded-lg border border-dashed border-amber-400/30 p-2.5 text-xs"><b className="text-amber-200">{m.title}</b><span className="block text-slate-500">{m.real ? 'Expected record absent' : 'Coverage gap'}</span></li>)}</ul></div>
          </div>
        </Panel>
      </div>

      <Panel title="Possible explanations" eyebrow="Ranked hypotheses" className="mb-6"
        actions={<span className="text-[11px] text-slate-500">Heuristic scores, not calibrated probabilities</span>}>
        <p className="mb-4 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-300"><Info size={14} className="mr-1.5 inline text-cyan-echo" />
          {dominant ? <>“{top.title}” leads by {pct(top.prob - second.prob)}, but the ranking changes as evidence is added.</> : <>No single explanation clearly dominates: the top two are within {pct(top.prob - second.prob)} of each other. More evidence is needed to separate them.</>}</p>
        <ol className="space-y-4">
          {c.hypotheses.map((h, i) => (
            <li key={h.id} className="rounded-xl border border-white/10 p-4">
              <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-slate-500">#{i + 1}</span><h3 className="text-sm font-semibold text-white">{h.title}</h3>
                {h.malicious && <Badge tone="rose">would indicate manipulation: needs corroboration</Badge>}<span className="ml-auto font-mono text-sm text-white">{pct(h.prob)}</span></div>
              <div className="mt-2"><Meter value={h.prob} band={c.halfWidth} tone={h.malicious ? 'rose' : 'cyan'} label={`Likelihood of ${h.title}`} /></div>
              <p className="mt-2 text-sm text-slate-400">{h.summary}</p>
              <div className="mt-3 grid gap-4 text-xs md:grid-cols-3">
                <div><p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-emerald-300">Supported by</p>{h.supports.length ? <ul className="space-y-1 text-slate-300">{h.supports.map((x) => <li key={x}>+ {x}</li>)}</ul> : <p className="text-slate-600">Nothing observed</p>}</div>
                <div><p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-rose-300">Weakened by</p>{h.weakens.length ? <ul className="space-y-1 text-slate-300">{h.weakens.map((x) => <li key={x}>− {x}</li>)}</ul> : <p className="text-slate-600">Nothing observed</p>}</div>
                <div><p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-cyan-echo">How to confirm or refute</p><ul className="space-y-1 text-slate-300">{h.tests.map((x) => <li key={x}>→ {x}</li>)}</ul></div>
              </div>
            </li>
          ))}
        </ol>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Uncertainty & confidence" eyebrow="How sure is the engine?">
          <dl className="space-y-4 text-sm">
            <div><div className="flex justify-between"><dt className="text-slate-400">Leading explanation</dt><dd className="font-mono text-white">{pct(top.prob)} ±{pct(c.halfWidth)}</dd></div><div className="mt-1.5"><Meter value={top.prob} band={c.halfWidth} label="Confidence in leading explanation" /></div></div>
            <div><div className="flex justify-between"><dt className="text-slate-400">Uncertainty (entropy across explanations)</dt><dd className="font-mono text-white">{pct(c.uncertainty)}</dd></div><div className="mt-1.5"><Meter value={c.uncertainty} tone="amber" label="Uncertainty" /></div></div>
            <div><div className="flex justify-between"><dt className="text-slate-400">Evidence completeness</dt><dd className="font-mono text-white">{pct(c.completeness)}</dd></div><div className="mt-1.5"><Meter value={c.completeness} tone="emerald" label="Evidence completeness" /></div></div>
            <div className="flex justify-between"><dt className="text-slate-400">Independent manipulation indicators</dt><dd className="font-mono text-white">{c.corroboration} <span className="text-slate-500">(2 needed to flag)</span></dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Intrusion / tampering likelihood</dt><dd className="font-mono text-white">{pct(c.maliciousProb)} <span className="text-slate-500">· benign {pct(1 - c.maliciousProb)}</span></dd></div>
          </dl>
          <p className="mt-4 text-[11px] leading-relaxed text-slate-500">Bands widen when sources are missing, unverified or lack an audit trail. The scoring multiplies prior likelihoods by indicator weights; it has not been calibrated against real incident outcomes.</p>
          {(c.missing.length > 0 || analysis.ignoredEvents > 0) && (
            <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs text-slate-400">
              {c.missing.map((m) => <p key={m.id}><b className={m.real ? 'text-amber-300' : 'text-slate-300'}>{m.title}.</b> {m.detail}</p>)}
              {analysis.ignoredEvents > 0 && <p>{analysis.ignoredEvents} classified event(s) were not compared because they appear in only one source.</p>}
            </div>)}
        </Panel>

        <Panel title="What-if evidence" eyebrow="Analyst-entered findings">
          <p className="mb-4 text-sm text-slate-400">Record what you learn from outside the uploaded logs and watch the conclusions move. These are your assertions, not verified data, so they are stored per case and labelled in reports.</p>
          <ul className="space-y-2">
            {ASSUMPTION_KEYS.map((k) => (
              <li key={k}><label className={cx('flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition', a[k] ? 'border-cyan-echo/50 bg-cyan-echo/5' : 'border-white/10 hover:border-white/25')}>
                <input type="checkbox" checked={!!a[k]} onChange={() => toggle(k)} className="mt-1 h-4 w-4 accent-cyan-400" />
                <span className="flex-1 text-slate-200">{ASSUME_LABEL[k]}<span className="block text-[11px] text-slate-500">{INDICATORS[k].lr.tamper <= 0.15 ? 'Weakens: log tampering' : `Favours: ${(['clock', 'gap', 'stale', 'bypass', 'tamper'] as const).filter((h) => INDICATORS[k].lr[h] >= 0.7).map((h) => c.hypotheses.find((x) => x.id === h)!.title.split(' (')[0].toLowerCase()).join(', ')}`}</span></span></label></li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between"><span className="text-xs text-slate-500">{Object.values(a).filter(Boolean).length} finding(s) applied</span><Btn size="sm" disabled={!Object.values(a).some(Boolean)} onClick={() => setAssumptions(inv.id, {})}>Clear all</Btn></div>
        </Panel>
      </div>
      <p className="mt-6 flex items-center gap-2 text-xs text-slate-600"><ScanSearch size={13} />Analysis run {fmtTime(analysis.ranAt, tz)} · {ev.length} evidence files · {c.records.length} classified records</p>
    </>
  );
}
