import { CheckCheck, Eye, HelpCircle, Split } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge, cx } from '../../components/dash/kit';
import { CATEGORY_HELP, TRUST_HELP, TRUST_LABEL, type Basis, type Category, type TrustStatus } from '../../lib/forensics/truth';

/** Each category has its own glyph and border style so meaning never relies on colour alone. */
export const CAT_STYLE: Record<Category, { icon: ReactNode; text: string; border: string; bar: string; tone: 'slate' | 'emerald' | 'rose' | 'amber'; hex: string }> = {
  OBSERVED: { icon: <Eye size={13} aria-hidden />, text: 'text-slate-200', border: 'border-slate-400/40', bar: 'bg-slate-400', tone: 'slate', hex: '#B4BECA' },
  CORROBORATED: { icon: <CheckCheck size={13} aria-hidden />, text: 'text-emerald-300', border: 'border-emerald-400/50', bar: 'bg-emerald-400', tone: 'emerald', hex: '#42B883' },
  CONTRADICTED: { icon: <Split size={13} aria-hidden />, text: 'text-rose-300', border: 'border-rose-500/50', bar: 'bg-rose-500', tone: 'rose', hex: '#E05252' },
  UNKNOWN: { icon: <HelpCircle size={13} aria-hidden />, text: 'text-amber-300', border: 'border-dashed border-amber-400/60', bar: 'bg-amber-400', tone: 'amber', hex: '#E6A23C' },
};

export const CatBadge = ({ c }: { c: Category }) => <Badge tone={CAT_STYLE[c].tone} className={c === 'UNKNOWN' ? 'border-dashed' : ''}><span title={CATEGORY_HELP[c]} className="inline-flex items-center gap-1">{CAT_STYLE[c].icon}{c}</span></Badge>;

const BASIS_HELP: Record<Basis, string> = {
  observed: 'Appears in an evidence file, or is a direct measurement of one.',
  inferred: 'Derived from observed records by a stated rule. Not itself logged.',
  simulated: 'A ranked what-if explanation. Never established.',
};
export const BasisTag = ({ b }: { b: Basis }) => <span title={BASIS_HELP[b]} className={cx('inline-flex items-center rounded border px-1.5 py-px font-mono text-[10px] uppercase tracking-wider', b === 'observed' ? 'border-white/15 text-slate-300' : b === 'inferred' ? 'border-violet-echo/50 text-violet-300' : 'border-dashed border-amber-400/50 text-amber-300')}>{b}</span>;

export const TRUST_TONE: Record<TrustStatus, 'emerald' | 'amber' | 'orange' | 'rose'> = { trusted: 'emerald', unverified: 'amber', modified: 'orange', compromised: 'rose' };
export const TRUST_HEX: Record<TrustStatus, string> = { trusted: '#42B883', unverified: '#E6A23C', modified: '#F97316', compromised: '#E05252' };
export const TrustBadge = ({ s }: { s: TrustStatus }) => <Badge tone={TRUST_TONE[s]}><span title={TRUST_HELP[s]}>{TRUST_LABEL[s]}</span></Badge>;

export const KIND_LABEL: Record<string, string> = {
  authentication: 'Authentication', attribution: 'Attribution', 'data-activity': 'Data activity', audit: 'Audit trail', presence: 'Presence', session: 'Session', record: 'Record',
  integrity: 'Integrity', sequence: 'Log continuity', ordering: 'Ordering', 'blind-spot': 'Coverage',
};

export const SectionLabel = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className="mb-2 flex items-center justify-between gap-2"><p className="ev-label">{children}</p>{right}</div>
);
