import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Btn, cx } from '../../components/dash/kit';
import { CATEGORIES, CATEGORY_HELP, type Category, type MatrixRow, type TruthReport } from '../../lib/forensics/truth';
import { BasisTag, CAT_STYLE, CatBadge, KIND_LABEL } from './shared';

const INITIAL = 5;

/** The central results panel: four categories, one column each. Rows whose category moved because of a trust mark are flagged. */
export function TruthMatrix({ report, selectedId, onSelect, openCat }: { report: TruthReport; selectedId: string | null; onSelect: (id: string) => void; openCat?: { cat: Category; n: number } | null }) {
  const [open, setOpen] = useState<Partial<Record<Category, boolean>>>({});
  useEffect(() => { if (openCat) { setOpen((o) => ({ ...o, [openCat.cat]: true })); document.getElementById(`matrix-${openCat.cat}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, [openCat]);
  const marked = report.analystMarks > 0;
  return (
    <div className="grid items-start gap-3 md:grid-cols-2" data-testid="truth-matrix">
      {CATEGORIES.map((cat) => {
        const rows = report.matrix[cat], st = CAT_STYLE[cat];
        const delta = report.counts[cat] - report.baselineCounts[cat];
        const shown = open[cat] ? rows : rows.slice(0, INITIAL);
        return (
          <section key={cat} id={`matrix-${cat}`} aria-label={`${cat} conclusions`} className={cx('glass flex min-h-[120px] flex-col rounded', cat === 'UNKNOWN' && 'border-dashed')}>
            <header className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-4 py-3">
              <div className="min-w-0">
                <h3 className={cx('flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em]', st.text)}>{st.icon}{cat}</h3>
                <p className="mt-0.5 text-xs text-slate-500">{CATEGORY_HELP[cat]}</p>
              </div>
              <div className="text-right">
                <p className={cx('font-mono text-2xl font-semibold leading-none', st.text)} data-testid={`count-${cat}`}>{rows.length}</p>
                {marked && delta !== 0 && <p className="mt-1 whitespace-nowrap font-mono text-[10px] text-amber-300" title="Change caused by trust marks">{delta > 0 ? '+' : ''}{delta} vs. no marks</p>}
              </div>
            </header>
            {rows.length === 0 ? <p className="px-4 py-5 text-sm text-slate-500">Nothing currently falls in this category.</p> : (
              <ul className="divide-y divide-white/[0.06]">
                {shown.map((r) => <Row key={r.conclusion.id} r={r} active={r.conclusion.id === selectedId} onSelect={onSelect} />)}
              </ul>
            )}
            {rows.length > INITIAL && <div className="mt-auto border-t border-white/[0.06] px-3 py-2"><Btn size="sm" variant="subtle" onClick={() => setOpen({ ...open, [cat]: !open[cat] })}>{open[cat] ? 'Show fewer' : `Show all ${rows.length}`}</Btn></div>}
          </section>
        );
      })}
    </div>
  );
}

function Row({ r, active, onSelect }: { r: MatrixRow; active: boolean; onSelect: (id: string) => void }) {
  const { conclusion: c, impact } = r;
  const changed = impact.effect === 'changed', preserved = impact.effect === 'preserved';
  return (
    <li>
      <button type="button" onClick={() => onSelect(c.id)} aria-current={active ? 'true' : undefined}
        className={cx('relative flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors hover:bg-white/[0.04] focus:outline-none focus-visible:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-echo/70', active && 'bg-white/[0.06]')}>
        {(active || changed) && <span aria-hidden className={cx('absolute inset-y-2 left-0 w-[2px]', changed ? 'bg-amber-400' : 'bg-white/60')} />}
        <span className="line-clamp-3 text-[13px] leading-snug text-slate-100">{c.statement}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{KIND_LABEL[c.kind]}</span>
          <BasisTag b={c.basis} />
          {changed && <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300"><span className="text-slate-500">{impact.from}</span><ArrowRight size={10} aria-hidden /><CatBadge c={impact.to} /></span>}
          {preserved && <span className="font-mono text-[10px] text-emerald-300" title="Touched by a trust mark, but independent evidence still holds it up.">preserved by independent evidence</span>}
        </span>
      </button>
    </li>
  );
}
