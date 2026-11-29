import { CheckCircle2, CircleDashed, ShieldOff } from 'lucide-react';
import { Badge, Btn, Panel, cx } from '../../components/dash/kit';
import { fmtDateTime, fmtDelta } from '../../lib/forensics/format';
import { go } from '../../hooks/useWorkspaceRoute';
import { type TruthReport } from '../../lib/forensics/truth';
import { SectionLabel } from './shared';

const IMPACT_TONE = { high: 'rose', medium: 'amber', low: 'slate' } as const;

export function BlindSpotsPanel({ report }: { report: TruthReport }) {
  const b = report.blind, c = b.completeness, name = (id: string) => report.evidence.find((e) => e.id === id)?.name ?? id;
  return (
    <div className="space-y-4">
      <Panel eyebrow="Completeness" title="What the evidence can and cannot answer">
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <div data-testid="completeness">
            <p className="font-mono text-4xl font-semibold text-white">{c.answerable}<span className="text-xl text-slate-500"> / {c.total}</span></p>
            <p className="mt-1 text-sm text-slate-300">investigative questions are answerable</p>
            <div className="mt-3 flex gap-1" role="img" aria-label={`${c.answerable} of ${c.total} questions answerable`}>{b.questions.map((q) => <span key={q.id} title={`${q.question} ${q.detail}`} className={cx('h-2 flex-1 rounded-sm', q.state === 'answerable' ? 'bg-amber-400' : 'border border-dashed border-slate-500')} />)}</div>
            <p className="mt-3 font-mono text-[11px] text-slate-500">{c.formula} = {(c.ratio * 100).toFixed(0)}%</p>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">A question counts only if every evidence category it needs is present, still usable (not marked modified or compromised) and has records inside the incident window{b.window ? ` (${fmtDateTime(b.window.start, 'utc').slice(11)} – ${fmtDateTime(b.window.end, 'utc').slice(11)})` : ''}. No weighting is applied.</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[[`${c.categoriesAvailable}/${c.categoriesTotal}`, 'categories present'], [`${c.verified.n}/${c.verified.total}`, 'files hash-verified'], [`${c.parsed.n}/${c.parsed.total}`, 'lines parsed']].map(([v, l]) => <div key={l} className="rounded border border-white/10 py-2"><dd className="font-mono text-sm text-slate-100">{v}</dd><dt className="font-mono text-[9px] uppercase tracking-wider text-slate-500">{l}</dt></div>)}
            </dl>
          </div>
          <div>
            <SectionLabel>Evidence inventory</SectionLabel>
            <ul className="grid gap-1.5 sm:grid-cols-2">{b.categories.map((k) => (
              <li key={k.id} className={cx('flex items-start gap-2 rounded border px-2.5 py-2 text-xs', k.state === 'available' ? 'border-white/10' : 'border-dashed border-amber-400/40')}>
                {k.state === 'available' ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" aria-hidden /> : k.state === 'unusable' ? <ShieldOff size={14} className="mt-0.5 shrink-0 text-rose-400" aria-hidden /> : <CircleDashed size={14} className="mt-0.5 shrink-0 text-amber-400" aria-hidden />}
                <span className="min-w-0"><span className="block text-slate-200">{k.label}: <span className={k.state === 'available' ? 'text-emerald-300' : k.state === 'unusable' ? 'text-rose-300' : 'text-amber-300'}>{k.state === 'available' ? 'Available' : k.state === 'unusable' ? 'Unusable' : 'Missing'}</span></span>
                  {k.providers.length > 0 && <span className="block truncate text-[11px] text-slate-500">{k.providers.map(name).join(', ')}{k.state === 'unusable' ? ' (marked modified or compromised)' : ''}</span>}</span>
              </li>))}</ul>
          </div>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Panel eyebrow="Blind spots" title={`What is missing (${b.spots.length})`}>
          {b.spots.length === 0 ? <p className="text-sm text-slate-400">Every evidence category is present and usable.</p> : (
            <ul className="space-y-3" data-testid="blind-spots">{b.spots.map((s) => (
              <li key={s.id} className="rounded border border-white/10 p-3">
                <div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-medium text-white">{s.label}</h4><Badge tone={s.state === 'unusable' ? 'rose' : 'amber'}>{s.state}</Badge><Badge tone={IMPACT_TONE[s.impact.level]}>{s.impact.level} impact</Badge></div>
                <p className="mt-1 text-[11px] text-slate-500">{s.impact.reasons.join('. ')}</p>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div><SectionLabel>Cannot be established</SectionLabel><ul className="space-y-1">{s.cannotEstablish.map((x) => <li key={x} className="text-xs leading-relaxed text-slate-300">· {x}</li>)}</ul></div>
                  <div><SectionLabel>Would help</SectionLabel><ul className="space-y-1">{s.wouldHelp.map((x) => <li key={x} className="text-xs leading-relaxed text-slate-300">· {x}</li>)}</ul></div>
                </div>
                {s.affectedFindings.length > 0 && <div className="mt-3"><SectionLabel>Open findings it could settle</SectionLabel><ul className="space-y-0.5">{s.affectedFindings.slice(0, 4).map((x) => <li key={x} className="text-xs text-amber-200">{x}</li>)}</ul></div>}
              </li>))}</ul>)}
          <p className="mt-3 text-[11px] text-slate-500">"Cannot be established" and "Would help" are forensic guidance for each missing evidence type, not findings extracted from your logs.</p>
          <div className="mt-3"><Btn variant="primary" size="sm" onClick={() => go('evidence')}>Add evidence</Btn></div>
        </Panel>

        <div className="space-y-4">
          <Panel eyebrow="Questions" title="Investigative questions">
            <ul className="space-y-1.5">{b.questions.map((q) => (
              <li key={q.id} className="flex items-start gap-2 text-xs"><span className={cx('mt-1 h-2 w-2 shrink-0 rounded-sm', q.state === 'answerable' ? 'bg-amber-400' : 'border border-dashed border-slate-500')} aria-hidden />
                <span><span className="text-slate-200">{q.question}</span><span className="block text-[11px] text-slate-500">{q.detail}</span></span></li>))}</ul>
          </Panel>
          <Panel eyebrow="Coverage" title="Unobserved time">
            {b.gaps.length === 0 ? <p className="text-xs text-slate-400">Every usable source has records across the whole incident window.</p> : <ul className="space-y-1.5">{b.gaps.map((g, i) => <li key={i} className="text-xs text-slate-300">{g.name}: no records for <span className="font-mono">{fmtDelta(g.to - g.from)}</span> <span className="text-slate-500">({fmtDateTime(g.from, 'utc').slice(11, 19)} → {fmtDateTime(g.to, 'utc').slice(11, 19)})</span></li>)}</ul>}
            <p className="mt-2 text-[11px] text-slate-500">A source with no records in a period may have been quiet or may not have been collecting. These spans cannot corroborate anything.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
