import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { Component, useEffect, useId, useRef, type ButtonHTMLAttributes, type ErrorInfo, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { InvStatus, Severity } from '../../lib/forensics/types';
import { STATUS_LABEL } from '../../lib/forensics/sources';
import { fmtDateTime } from '../../lib/forensics/format';
import { dismissToast, useWS } from '../../store/workspace';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

export function Panel({ title, eyebrow, actions, children, className = '', pad = true }: { title?: ReactNode; eyebrow?: string; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('glass brackets rounded', pad && 'p-5', className)}>
      {(title || actions) && (
        <header className={cx('mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-3', !pad && 'mx-5 mt-5')}>
          <div className="min-w-0">
            {eyebrow && <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-echo"><span aria-hidden className="h-1.5 w-1.5 bg-cyan-echo" />{eyebrow}</p>}
            {title && <h2 className="mt-0.5 text-[15px] font-semibold text-white">{title}</h2>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

function CaseStrip() {
  const s = useWS();
  const inv = s.investigations.find((i) => i.id === s.activeId);
  if (!inv) return null;
  const count = s.evidence.filter((e) => e.invId === inv.id).length;
  return (
    <dl aria-label="Active investigation metadata" className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-y border-white/[0.07] py-2 font-mono text-[11px] text-slate-500">
      <div className="flex items-center gap-1.5"><dt className="sr-only">Case</dt><dd className="text-amber-300">{inv.id}</dd></div>
      <div className="flex items-center gap-1.5"><dt>Owner</dt><dd className="text-slate-300">{inv.owner}</dd></div>
      <div className="flex items-center gap-1.5"><dt>Evidence</dt><dd className="text-slate-300">{count} file{count === 1 ? '' : 's'}</dd></div>
      <div className="flex items-center gap-1.5"><dt>Updated</dt><dd className="text-slate-300">{fmtDateTime(inv.updatedAt, s.settings.tz)}</dd></div>
      <div className="flex items-center gap-1.5"><dt className="sr-only">Severity</dt><dd><SevBadge s={inv.severity} /></dd></div>
      {inv.isDemo && <div className="flex items-center gap-1.5"><dt className="sr-only">Data</dt><dd><DemoTag /></dd></div>}
    </dl>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-xl font-semibold tracking-tight text-slate-50 md:text-2xl"><span aria-hidden className="h-6 w-1 rounded-sm bg-cyan-echo shadow-[0_0_12px_rgba(230,162,60,.6)]" />{title}</h1>
          {sub && <p className="mt-1 max-w-3xl text-sm text-slate-400">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <CaseStrip />
    </>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'subtle'; size?: 'sm' | 'md'; busy?: boolean };
export function Btn({ variant = 'ghost', size = 'md', busy, className, children, disabled, type = 'button', ...p }: BtnProps) {
  const v = {
    primary: 'bg-gradient-to-b from-amber-300 to-cyan-echo text-ink shadow-[0_8px_20px_-8px_rgba(230,162,60,.65)] hover:from-amber-200 hover:to-amber-300',
    ghost: 'border border-steel/50 text-slate-200 hover:border-cyan-echo/60 hover:bg-white/5',
    subtle: 'text-slate-300 hover:bg-white/5 hover:text-white',
    danger: 'border border-rose-500/40 text-rose-300 hover:bg-rose-500/10',
  }[variant];
  return (
    <button type={type} disabled={disabled || busy} {...p}
      className={cx('inline-flex items-center justify-center gap-2 rounded-md font-medium transition active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70 disabled:cursor-not-allowed disabled:opacity-45', size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm', v, className)}>
      {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}{children}
    </button>
  );
}
const field = 'w-full rounded-lg border border-white/10 bg-ink/60 px-3 py-2 text-sm text-slate-100 shadow-inner transition placeholder:text-slate-500 hover:border-white/20 focus:border-cyan-echo/60 focus:outline-none focus:ring-2 focus:ring-cyan-echo/25';
export function Input({ label, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const id = useId();
  return <div>{label && <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-400">{label}</label>}<input id={id} {...p} className={cx(field, className)} /></div>;
}
export function Select({ label, className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  const id = useId();
  return <div>{label && <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-400">{label}</label>}<select id={id} {...p} className={cx(field, 'pr-8', className)}>{children}</select></div>;
}
export function Textarea({ label, className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  const id = useId();
  return <div>{label && <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-400">{label}</label>}<textarea id={id} {...p} className={cx(field, 'min-h-[88px] resize-y', className)} /></div>;
}
export function Chip({ active, onClick, children, count }: { active?: boolean; onClick: () => void; children: ReactNode; count?: number }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cx('rounded border px-2.5 py-1 font-mono text-[11px] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70', active ? 'border-cyan-echo/60 bg-cyan-echo/10 text-cyan-echo' : 'border-white/10 text-slate-400 hover:border-white/25 hover:text-white')}>
      {children}{count !== undefined && <span className="ml-1.5 font-mono text-[10px] opacity-70">{count}</span>}
    </button>
  );
}

const TONES: Record<string, string> = {
  rose: 'border-rose-500/40 bg-rose-500/10 text-rose-300', orange: 'border-orange-400/40 bg-orange-400/10 text-orange-300',
  amber: 'border-amber-400/40 bg-amber-400/10 text-amber-300', emerald: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  sky: 'border-sky-400/40 bg-sky-400/10 text-sky-300', cyan: 'border-cyan-echo/40 bg-cyan-echo/10 text-cyan-echo',
  violet: 'border-violet-echo/50 bg-violet-echo/10 text-violet-300', slate: 'border-white/15 bg-white/5 text-slate-300',
};
export function Badge({ tone = 'slate', children, className }: { tone?: keyof typeof TONES; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider', TONES[tone], className)}>{children}</span>;
}
export const SEV_TONE: Record<Severity, string> = { critical: 'rose', high: 'orange', medium: 'amber', low: 'sky' };
export const SevBadge = ({ s }: { s: Severity }) => <Badge tone={SEV_TONE[s]}>{s}</Badge>;
const STATUS_TONE: Record<InvStatus, string> = { open: 'cyan', in_review: 'violet', escalated: 'rose', closed: 'slate' };
export const StatusBadge = ({ s }: { s: InvStatus }) => <Badge tone={STATUS_TONE[s]}>{STATUS_LABEL[s]}</Badge>;
export const DemoTag = ({ className }: { className?: string }) => <Badge tone="amber" className={className}>Demo data</Badge>;

export const Skeleton = ({ className = '' }: { className?: string }) => <div aria-hidden className={cx('ev-skeleton rounded bg-white/[0.05]', className)} />;
export function PageSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-5">
      <Skeleton className="h-8 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: cards }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 lg:col-span-2" /><Skeleton className="h-72" /></div>
      <Skeleton className="h-56" />
    </div>
  );
}
export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-cyan-echo">{icon}</div>
      <h3 className="mt-4 text-base font-medium text-white">{title}</h3>
      {body && <p className="mt-1.5 max-w-md text-sm text-slate-400">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function ErrorState({ title = 'Something went wrong', detail, onRetry }: { title?: string; detail?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-2xl border border-rose-500/30 bg-rose-500/5 px-6 py-10 text-center">
      <AlertTriangle className="text-rose-400" size={28} />
      <h3 className="mt-3 text-base font-medium text-white">{title}</h3>
      {detail && <p className="mt-1.5 max-w-lg break-words font-mono text-xs text-rose-200/80">{detail}</p>}
      {onRetry && <Btn className="mt-5" onClick={onRetry}>Try again</Btn>}
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { err: Error | null; key?: string }> {
  state: { err: Error | null; key?: string } = { err: null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  static getDerivedStateFromProps(p: { resetKey?: string }, s: { err: Error | null; key?: string }) { return p.resetKey !== s.key ? { err: null, key: p.resetKey } : null; }
  componentDidCatch(e: Error, i: ErrorInfo) { console.error('[ECHOSHIFT] view crashed', e, i.componentStack); }
  render() {
    return this.state.err
      ? <ErrorState title="This view failed to render" detail={this.state.err.message} onRetry={() => this.setState({ err: null })} />
      : this.props.children;
  }
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled'));
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', on);
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus(), 30);
    return () => { window.removeEventListener('keydown', on); prev?.focus?.(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }}
            className={cx('max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-white/10 bg-[#101720] p-6 shadow-2xl sm:rounded-2xl', wide ? 'max-w-2xl' : 'max-w-lg')}>
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-white">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white"><X size={18} /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Toaster() {
  const { toasts } = useWS();
  const icon = { ok: <CheckCircle2 size={16} className="text-emerald-400" />, error: <AlertTriangle size={16} className="text-rose-400" />, info: <Info size={16} className="text-cyan-echo" /> };
  return (
    <div aria-live="polite" className="no-print pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(92vw,380px)] flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
            className="pointer-events-auto flex items-start gap-3 rounded border border-white/[0.12] bg-surface p-3 text-sm text-slate-200 shadow-xl">
            <span className="mt-0.5">{icon[t.kind]}</span><span className="flex-1">{t.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismissToast(t.id)} className="text-slate-500 hover:text-white"><X size={14} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Meter({ value, band, tone = 'cyan', label }: { value: number; band?: number; tone?: 'cyan' | 'violet' | 'rose' | 'amber' | 'emerald'; label?: string }) {
  const color = { cyan: '#E6A23C', violet: '#7C94AF', rose: '#E05252', amber: '#E6A23C', emerald: '#42B883' }[tone];
  const v = Math.max(0, Math.min(1, value)), b = band ?? 0;
  return (
    <div role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label} className="relative h-1.5 w-full rounded-sm bg-white/10">
      <div className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${v * 100}%`, background: color }} />
      {b > 0 && <div className="absolute inset-y-[-2px] rounded-sm border border-white/50 bg-white/10" style={{ left: `${Math.max(0, v - b) * 100}%`, width: `${(Math.min(1, v + b) - Math.max(0, v - b)) * 100}%` }} title="Uncertainty band" />}
    </div>
  );
}
export const Mono = ({ children, className = '' }: { children: ReactNode; className?: string }) => <span className={cx('font-mono text-xs', className)}>{children}</span>;
