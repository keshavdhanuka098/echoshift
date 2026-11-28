import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell, Briefcase, ChevronDown, ChevronsLeft, ChevronsRight, FileSearch, FileText, FlaskConical, Fingerprint, LayoutDashboard, LogOut,
  Menu, Network, Undo2, ScanSearch, Search, Settings as Cog, Sparkles, Waypoints, X, Check,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fmtAgo } from '../../lib/forensics/format';
import { notifications } from '../../lib/forensics/portfolio';
import { STATUS_LABEL } from '../../lib/forensics/sources';
import { go, type View } from '../../hooks/useWorkspaceRoute';
import { navigate } from '../../hooks/useRoute';
import { exportWorkspace, markRead, setActive, useWS } from '../../store/workspace';
import { download } from '../../lib/forensics/format';
import { LogoMark, Wordmark } from '../Logo';
import { Badge, StatusBadge, cx } from './kit';
import { CommandPalette, openPalette } from './CommandPalette';

export const NAV: { view: View; label: string; icon: ReactNode }[] = [
  { view: 'overview', label: 'Overview', icon: <LayoutDashboard size={18} /> },
  { view: 'investigations', label: 'Investigations', icon: <Briefcase size={18} /> },
  { view: 'evidence', label: 'Evidence Explorer', icon: <FileSearch size={18} /> },
  { view: 'consistency', label: 'Consistency Engine', icon: <ScanSearch size={18} /> },
  { view: 'timeline', label: 'Incident Timeline', icon: <Waypoints size={18} /> },
  { view: 'graph', label: 'Evidence Graph', icon: <Network size={18} /> },
  { view: 'lab', label: 'What-If Lab', icon: <FlaskConical size={18} /> },
  { view: 'dna', label: 'Evidence DNA', icon: <Fingerprint size={18} /> },
  { view: 'reversal', label: 'Attack Reversal', icon: <Undo2 size={18} /> },
  { view: 'assistant', label: 'AI Forensic Assistant', icon: <Sparkles size={18} /> },
  { view: 'reports', label: 'Reports', icon: <FileText size={18} /> },
  { view: 'settings', label: 'Settings', icon: <Cog size={18} /> },
];

/** Sidebar grouping: label shown above the first item of each group. */
const GROUP_START: Partial<Record<View, string>> = { overview: 'Workspace', evidence: 'Evidence', lab: 'Analysis', reports: 'Output' };

const COLLAPSE_KEY = 'echoshift:sidebar-collapsed';

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open, close]);
  return ref;
}

/* ------------------------------ sidebar ------------------------------ */
function SidebarBody({ view, collapsed, onNav }: { view: View; collapsed: boolean; onNav?: () => void }) {
  return (
    <nav aria-label="Primary" className="dash-scroll flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-3">
      {NAV.map((n) => {
        const active = n.view === view;
        const group = GROUP_START[n.view];
        return (
          <div key={n.view} className="contents">
          {group && (collapsed ? <div aria-hidden className="mx-3 mb-1 mt-3 border-t border-white/[0.09]" /> : <p className="ev-label mb-1 mt-4 px-3 first:mt-1">{group}</p>)}
          <button type="button" onClick={() => { go(n.view); onNav?.(); }} aria-current={active ? 'page' : undefined} title={collapsed ? n.label : undefined}
            className={cx('group relative flex w-full items-center gap-3 rounded px-3 py-2 text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70',
              active ? 'bg-cyan-echo/[0.08] text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100', collapsed && 'justify-center px-0')}>
            {active && <span aria-hidden className="absolute inset-y-1 left-0 w-[2px] bg-cyan-echo" />}
            <span className={active ? 'text-cyan-echo' : ''}>{n.icon}</span>
            {!collapsed && <span className="truncate">{n.label}</span>}
          </button>
          </div>
        );
      })}
      <div className={cx('mt-auto border-t border-white/10 pt-3 text-[10px] leading-relaxed text-slate-500', collapsed && 'hidden')}>
        <p>Made by</p>
        <a href="https://www.linkedin.com/in/keshov-dhanuka-439844355/" target="_blank" rel="noopener noreferrer" className="block hover:text-cyan-echo">Keshov Dhanuka</a>
        <a href="https://www.linkedin.com/in/swasti-jha-097132344/" target="_blank" rel="noopener noreferrer" className="block hover:text-cyan-echo">Swasti Jha</a>
      </div>
    </nav>
  );
}

export function Sidebar({ view, mobileOpen, closeMobile }: { view: View; mobileOpen: boolean; closeMobile: () => void }) {
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } });
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1'); } catch { /* ignore */ } return !c; });
  return (
    <>
      <motion.aside initial={false} animate={{ width: collapsed ? 72 : 264 }} transition={{ duration: 0.2, ease: 'easeOut' }}
        className="no-print hidden shrink-0 flex-col border-r border-white/10 bg-[#0B1118] lg:flex" aria-label="Sidebar">
        <div className={cx('flex h-16 items-center border-b border-white/10', collapsed ? 'justify-center' : 'gap-3 px-5')}>
          <button type="button" onClick={() => navigate('home')} aria-label="ECHOSHIFT home" className="flex items-center gap-3">
            <LogoMark size={30} />{!collapsed && <Wordmark className="text-[13px]" />}
          </button>
        </div>
        <SidebarBody view={view} collapsed={collapsed} />
        <button type="button" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}
          className="m-3 flex items-center justify-center gap-2 rounded-lg border border-white/10 py-2 text-xs text-slate-400 hover:bg-white/5 hover:text-white">
          {collapsed ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} />Collapse</>}
        </button>
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closeMobile} />
            <motion.aside initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ duration: 0.2 }} className="absolute inset-y-0 left-0 flex w-[264px] flex-col bg-[#0B1118] shadow-2xl" aria-label="Navigation menu">
              <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
                <span className="flex items-center gap-3"><LogoMark size={30} /><Wordmark className="text-[13px]" /></span>
                <button type="button" onClick={closeMobile} aria-label="Close menu" className="p-1 text-slate-400"><X size={20} /></button>
              </div>
              <SidebarBody view={view} collapsed={false} onNav={closeMobile} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

/* ------------------------------ global search ------------------------------ */
interface Hit { key: string; group: string; title: string; sub: string; run: () => void }
function GlobalSearch() {
  const s = useWS();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const box = useDismiss(open, close);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') { e.preventDefault(); input.current?.focus(); setOpen(true); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const hits = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const out: Hit[] = [];
    const pick = (fn: () => void) => () => { fn(); setOpen(false); setQ(''); };
    s.investigations.filter((i) => `${i.id} ${i.title} ${i.description} ${i.tags.join(' ')}`.toLowerCase().includes(t)).slice(0, 5)
      .forEach((i) => out.push({ key: i.id, group: 'Investigations', title: `${i.id} · ${i.title}`, sub: `${i.severity} · ${STATUS_LABEL[i.status]}`, run: pick(() => { setActive(i.id); go('investigations', i.id); }) }));
    s.evidence.filter((e) => `${e.name} ${e.sha256} ${e.sourceName}`.toLowerCase().includes(t)).slice(0, 5)
      .forEach((e) => out.push({ key: e.id, group: 'Evidence', title: e.name, sub: `${e.invId} · ${e.sourceName}`, run: pick(() => { setActive(e.invId); go('evidence', e.id); }) }));
    let n = 0;
    outer: for (const e of s.evidence) for (const ev of e.events) {
      if (`${ev.message} ${ev.actor ?? ''} ${ev.ip ?? ''} ${ev.record ?? ''} ${ev.session ?? ''} ${ev.host ?? ''}`.toLowerCase().includes(t)) {
        out.push({ key: ev.id, group: 'Events', title: ev.message.slice(0, 90), sub: `${e.name} · line ${ev.line}${ev.actor ? ' · ' + ev.actor : ''}`, run: pick(() => { setActive(e.invId); go('evidence', e.id, ev.id); }) });
        if (++n >= 6) break outer;
      }
    }
    return out;
  }, [q, s.investigations, s.evidence]);

  useEffect(() => setIdx(0), [q]);
  const groups = [...new Set(hits.map((h) => h.group))];

  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
      <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} type="search" aria-label="Search investigations, evidence and events"
        placeholder="Search cases, evidence, events…" role="combobox" aria-expanded={open && q.length > 1} aria-controls="global-search-results"
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(hits.length - 1, i + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
          if (e.key === 'Enter' && hits[idx]) hits[idx].run();
        }}
        className="w-full rounded-lg border border-white/10 bg-white/[0.04] py-2 pl-9 pr-12 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-echo/60 focus:outline-none focus:ring-1 focus:ring-cyan-echo/40" />
      <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-white/15 px-1.5 font-mono text-[10px] text-slate-500 sm:block">/</kbd>
      {open && q.trim().length >= 2 && (
        <div id="global-search-results" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-white/10 bg-[#101720] p-2 shadow-2xl">
          {hits.length === 0 && <p className="px-3 py-6 text-center text-sm text-slate-400">No results for “{q}”.</p>}
          {groups.map((g) => (
            <div key={g}>
              <p className="px-3 pb-1 pt-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">{g}</p>
              {hits.map((h, i) => h.group === g && (
                <button key={h.key} role="option" aria-selected={i === idx} type="button" onClick={h.run} onMouseEnter={() => setIdx(i)}
                  className={cx('block w-full rounded-lg px-3 py-2 text-left', i === idx ? 'bg-white/10' : 'hover:bg-white/5')}>
                  <span className="block truncate text-sm text-white">{h.title}</span><span className="block truncate text-xs text-slate-500">{h.sub}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ investigation status ------------------------------ */
function CaseSwitcher() {
  const s = useWS();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  const inv = s.investigations.find((i) => i.id === s.activeId);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label="Active investigation"
        className="flex max-w-[320px] items-center gap-2 rounded border border-white/10 px-3 py-1.5 text-left text-xs hover:bg-white/5">
        {inv ? <>
          <span className="hidden min-w-0 sm:block"><span className="block truncate font-mono text-[11px] text-amber-300">{inv.id}</span><span className="hidden truncate text-[11px] text-slate-400 2xl:block">{inv.title}</span></span><StatusBadge s={inv.status} />
        </> : <span className="text-slate-400">No active case</span>}
        <ChevronDown size={14} className="shrink-0 text-slate-500" />
      </button>
      {open && (
        <div role="listbox" className="absolute right-0 top-full z-50 mt-2 w-[min(92vw,340px)] rounded-xl border border-white/10 bg-[#101720] p-2 shadow-2xl">
          <p className="px-3 pb-1 pt-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">Switch investigation</p>
          {s.investigations.length === 0 && <p className="px-3 py-4 text-sm text-slate-400">No investigations yet.</p>}
          {s.investigations.map((i) => (
            <button key={i.id} role="option" aria-selected={i.id === s.activeId} type="button" onClick={() => { setActive(i.id); setOpen(false); }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-white/5">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm text-white">{i.title}</span><span className="font-mono text-[11px] text-slate-500">{i.id}</span></span>
              {i.id === s.activeId ? <Check size={15} className="text-cyan-echo" /> : <StatusBadge s={i.status} />}
            </button>
          ))}
          <button type="button" onClick={() => { go('investigations'); setOpen(false); }} className="mt-1 w-full rounded-lg border-t border-white/10 px-3 py-2 text-left text-xs text-cyan-echo hover:bg-white/5">Manage investigations →</button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ notifications ------------------------------ */
function Notifications() {
  const s = useWS();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  const list = useMemo(() => notifications(s), [s]);
  const unread = list.filter((n) => !s.readIds.includes(n.id));
  const dot = { critical: 'bg-rose-500', warn: 'bg-amber-400', info: 'bg-cyan-echo' };
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ''}`} aria-expanded={open}
        className="relative rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 hover:text-white">
        <Bell size={18} />
        {unread.length > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(92vw,380px)] rounded-xl border border-white/10 bg-[#101720] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h2 className="text-sm font-semibold text-white">Notifications</h2>
            <button type="button" disabled={!unread.length} onClick={() => markRead(list.map((n) => n.id))} className="text-xs text-cyan-echo disabled:text-slate-600">Mark all read</button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {list.length === 0 && <p className="px-3 py-8 text-center text-sm text-slate-400">You're all caught up.</p>}
            {list.map((n) => (
              <button key={n.id} type="button" onClick={() => { markRead([n.id]); if (n.invId) setActive(n.invId); go(n.view as View); setOpen(false); }}
                className="flex w-full gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-white/5">
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', dot[n.level], s.readIds.includes(n.id) && 'opacity-30')} />
                <span className="min-w-0 flex-1"><span className={cx('block text-sm', s.readIds.includes(n.id) ? 'text-slate-400' : 'text-white')}>{n.text}</span><span className="block text-xs text-slate-500">{n.sub}</span></span>
                <span className="shrink-0 text-[11px] text-slate-500">{fmtAgo(n.at)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ profile ------------------------------ */
function Profile() {
  const { settings } = useWS();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  const initials = settings.analystName.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || 'A';
  const item = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/5';
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Profile menu" aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded border border-steel/60 bg-steel/30 font-mono text-xs font-semibold text-slate-100 hover:border-cyan-echo/60">{initials}</button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-white/10 bg-[#101720] p-2 shadow-2xl">
          <div className="px-3 py-2"><p className="text-sm font-medium text-white">{settings.analystName}</p><p className="text-xs text-slate-500">{settings.analystRole}</p></div>
          <div className="my-1 border-t border-white/10" />
          <button type="button" className={item} onClick={() => { go('settings'); setOpen(false); }}><Cog size={15} />Settings</button>
          <button type="button" className={item} onClick={() => { download(`echoshift-workspace-${Date.now()}.json`, exportWorkspace(), 'application/json'); setOpen(false); }}><FileText size={15} />Export workspace</button>
          <button type="button" className={item} onClick={() => navigate('home')}><LogOut size={15} />Back to website</button>
        </div>
      )}
    </div>
  );
}

export function Topbar({ openMenu }: { openMenu: () => void }) {
  return (
    <header className="no-print flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.09] bg-[#0B1118] px-4 md:px-6">
      <button type="button" onClick={openMenu} aria-label="Open menu" className="rounded-lg p-2 text-slate-300 hover:bg-white/5 lg:hidden"><Menu size={20} /></button>
      <GlobalSearch />
      <CommandPalette nav={NAV} />
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <button type="button" onClick={openPalette} aria-label="Open command palette (Ctrl+K)" className="hidden items-center gap-2 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-slate-400 hover:bg-white/5 hover:text-white md:flex"><Search size={14} />Commands<kbd className="rounded border border-white/15 px-1.5 font-mono text-[10px]">Ctrl K</kbd></button>
        <Badge tone="emerald" className="hidden xl:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Local workspace</Badge>
        <CaseSwitcher /><Notifications /><Profile />
      </div>
    </header>
  );
}
