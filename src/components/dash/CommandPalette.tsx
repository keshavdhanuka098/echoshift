import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { navigate } from '../../hooks/useRoute';
import { go, type View } from '../../hooks/useWorkspaceRoute';
import { download } from '../../lib/forensics/format';
import { STATUS_LABEL } from '../../lib/forensics/sources';
import { exportWorkspace, requestNewInvestigation, setActive, toast, updateSettings, useWS } from '../../store/workspace';
import { Modal, cx } from './kit';

interface Cmd { key: string; group: string; title: string; sub?: string; icon?: ReactNode; keywords?: string; run: () => void }
const NAV_KEYWORDS: Record<string, string> = {
  overview: 'home dashboard summary', truth: 'forensic truth matrix contamination compromised blind spots clock drift timeline dependency observed corroborated contradicted unknown', investigations: 'cases list filter', evidence: 'upload files logs events', consistency: 'contradictions conflicts disagree engine',
  timeline: 'sequence events order', graph: 'relationships network nodes', lab: 'hypothesis hypotheses what-if reconstruction counterfactual replay',
  dna: 'hash sha256 fingerprint integrity provenance lineage custody', reversal: 'attack entry point trace backwards reverse origin',
  assistant: 'ai ask question chat copilot', reports: 'pdf export print document', settings: 'preferences timezone theme',
};
export interface NavItem { view: View; label: string; icon: ReactNode }

/** Ctrl/⌘+K command palette: navigation, actions, case switching and search across investigations, evidence and events. */
export function CommandPalette({ nav }: { nav: NavItem[] }) {
  const s = useWS();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const prev = useRef<HTMLElement | null>(null);
  const close = () => { setOpen(false); setQ(''); prev.current?.focus?.(); };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName, typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable;
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); prev.current = document.activeElement as HTMLElement; setOpen((o) => !o); setQ(''); setIdx(0); }
      else if (e.key === '?' && !typing && !open) { e.preventDefault(); setHelp(true); }
    };
    window.addEventListener('keydown', on);
    const openEv = () => { prev.current = document.activeElement as HTMLElement; setOpen(true); };
    window.addEventListener('echoshift:palette', openEv);
    return () => { window.removeEventListener('keydown', on); window.removeEventListener('echoshift:palette', openEv); };
  }, [open]);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 20); }, [open]);

  const cmds = useMemo<Cmd[]>(() => {
    const c: Cmd[] = nav.map((n) => ({ key: `nav:${n.view}`, group: 'Go to', title: n.label, icon: n.icon, keywords: `${n.view} ${NAV_KEYWORDS[n.view] ?? ''}`, run: () => go(n.view) }));
    c.push(
      { key: 'act:new', group: 'Actions', title: 'Create new investigation', keywords: 'add case open', run: () => { go('investigations'); requestNewInvestigation(); } },
      { key: 'act:upload', group: 'Actions', title: 'Add evidence to the active case', keywords: 'upload log file', run: () => go('evidence') },
      { key: 'act:tz', group: 'Actions', title: `Show times in ${s.settings.tz === 'utc' ? 'local time' : 'UTC'}`, keywords: 'timezone display', run: () => { updateSettings({ tz: s.settings.tz === 'utc' ? 'local' : 'utc' }); toast('ok', 'Time display changed'); } },
      { key: 'act:export', group: 'Actions', title: 'Export workspace (JSON)', keywords: 'backup download', run: () => { download(`echoshift-workspace-${new Date().toISOString().slice(0, 10)}.json`, exportWorkspace(), 'application/json'); toast('ok', 'Workspace exported'); } },
      { key: 'act:keys', group: 'Actions', title: 'Keyboard shortcuts', keywords: 'help ?', run: () => setHelp(true) },
      { key: 'act:home', group: 'Actions', title: 'Back to website', keywords: 'landing home', run: () => navigate('home') },
    );
    s.investigations.forEach((i) => c.push({ key: `case:${i.id}`, group: 'Switch case', title: `${i.id} · ${i.title}`, sub: `${i.severity} · ${STATUS_LABEL[i.status]}${i.id === s.activeId ? ' · active' : ''}`, keywords: `${i.description} ${i.tags.join(' ')} ${i.owner}`, run: () => { setActive(i.id); go('investigations', i.id); } }));
    return c;
  }, [nav, s.investigations, s.activeId, s.settings.tz]);

  const results = useMemo<Cmd[]>(() => {
    const t = q.trim().toLowerCase();
    if (!t) return cmds.filter((x) => x.group !== 'Switch case').concat(cmds.filter((x) => x.group === 'Switch case').slice(0, 5));
    const toks = t.split(/\s+/);
    const hit = (x: string) => toks.every((k) => x.toLowerCase().includes(k));
    const out = cmds.filter((x) => hit(`${x.title} ${x.sub ?? ''} ${x.keywords ?? ''}`));
    if (t.length >= 2) {
      s.evidence.filter((e) => hit(`${e.id} ${e.name} ${e.sha256} ${e.sourceName}`)).slice(0, 5)
        .forEach((e) => out.push({ key: `ev:${e.id}`, group: 'Evidence', title: e.name, sub: `${e.invId} · ${e.sourceName}`, run: () => { setActive(e.invId); go('evidence', e.id); } }));
      let n = 0;
      outer: for (const e of s.evidence) for (const ev of e.events) {
        if (hit(`${ev.message} ${ev.actor ?? ''} ${ev.ip ?? ''} ${ev.record ?? ''} ${ev.session ?? ''} ${ev.host ?? ''} ${ev.device ?? ''}`)) {
          out.push({ key: `event:${ev.id}`, group: 'Events', title: ev.message.slice(0, 90), sub: `${e.name} · line ${ev.line}${ev.actor ? ' · ' + ev.actor : ''}`, run: () => { setActive(e.invId); go('evidence', e.id, ev.id); } });
          if (++n >= 6) break outer;
        }
      }
    }
    return out;
  }, [q, cmds, s.evidence]);

  useEffect(() => setIdx(0), [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [idx]);
  const groups = [...new Set(results.map((r) => r.group))];
  const run = (c?: Cmd) => { if (!c) return; setOpen(false); setQ(''); c.run(); };

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-[65] flex items-start justify-center bg-black/70 p-4 pt-[12vh] backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
            <motion.div role="dialog" aria-modal="true" aria-label="Command palette" initial={{ y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: 0.15 }}
              className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#101720] shadow-2xl">
              <div className="flex items-center gap-3 border-b border-white/10 px-4"><Search size={16} className="text-slate-500" aria-hidden />
                <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={results[idx] ? `pal-${results[idx].key}` : undefined} aria-label="Type a command or search"
                  placeholder="Type a command, or search cases, evidence and events…" className="w-full bg-transparent py-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(results.length - 1, i + 1)); }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
                    else if (e.key === 'Enter') { e.preventDefault(); run(results[idx]); }
                    else if (e.key === 'Escape') { e.preventDefault(); close(); }
                    else if (e.key === 'Tab') e.preventDefault();
                  }} />
                <kbd className="rounded border border-white/15 px-1.5 font-mono text-[10px] text-slate-500">Esc</kbd></div>
              <div ref={list} id="palette-list" role="listbox" aria-label="Results" className="dash-scroll max-h-[50vh] overflow-y-auto p-2">
                {results.length === 0 && <p className="px-3 py-8 text-center text-sm text-slate-400">Nothing matches “{q}”. Try a user, IP address, record number, file name or case ID.</p>}
                {groups.map((g) => (
                  <div key={g} role="group" aria-label={g}><p className="px-3 pb-1 pt-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">{g}</p>
                    {results.map((r, i) => r.group === g && (
                      <button key={r.key} id={`pal-${r.key}`} role="option" aria-selected={i === idx} type="button" tabIndex={-1} onClick={() => run(r)} onMouseMove={() => setIdx(i)}
                        className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left', i === idx ? 'bg-white/10' : 'hover:bg-white/5')}>
                        {r.icon && <span className="text-slate-400">{r.icon}</span>}
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm text-white">{r.title}</span>{r.sub && <span className="block truncate text-xs text-slate-500">{r.sub}</span>}</span>
                        {i === idx && <CornerDownLeft size={14} className="text-slate-500" aria-hidden />}</button>))}
                  </div>))}
              </div>
              <div className="flex items-center gap-4 border-t border-white/10 px-4 py-2 text-[11px] text-slate-500"><span>↑↓ navigate</span><span>↵ select</span><span>Esc close</span><span className="ml-auto">Press ? for shortcuts</span></div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <Modal open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts">
        <dl className="space-y-2 text-sm">
          {[['Ctrl / ⌘ + K', 'Open the command palette'], ['/', 'Focus the search box'], ['?', 'Show this list'], ['Esc', 'Close dialogs and menus'], ['← → in hypothesis tabs', 'Switch hypothesis'], ['↑ ↓ or j k in Attack Reversal', 'Step through the trace'], ['Tab / Shift+Tab', 'Move between controls'], ['Enter / Space on graph and timeline points', 'Open or select']].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 border-b border-white/5 pb-2"><dt className="text-slate-300">{v}</dt><dd><kbd className="rounded border border-white/15 px-2 py-0.5 font-mono text-xs text-slate-200">{k}</kbd></dd></div>))}
        </dl>
      </Modal>
    </>
  );
}
export const openPalette = () => window.dispatchEvent(new Event('echoshift:palette'));
