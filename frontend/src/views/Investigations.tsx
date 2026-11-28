import { ArrowLeft, Briefcase, CheckCircle2, FileSearch, FileText, GitCompare, Network, Plus, Search, Trash2, Waypoints } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Btn, Chip, DemoTag, EmptyState, Modal, Mono, PageHeader, Panel, Select, SevBadge, StatusBadge, Textarea, Input } from '../components/dash/kit';
import { fmtAgo, fmtDateTime, fmtBytes } from '../lib/forensics/format';
import { SEVERITY_ORDER, SOURCE_LABEL, STATUS_LABEL, STATUSES } from '../lib/forensics/sources';
import type { InvStatus, Severity } from '../lib/forensics/types';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { clearNewInvestigationRequest, deleteInvestigation, getAnalysis, setActive, toast, updateInvestigation, useWS } from '../store/workspace';
import { NewInvestigationModal } from './NewInvestigation';
import { Stat } from './common';
import { IntegrityBadge } from './EvidenceExplorer';

export default function Investigations({ route }: { route: WRoute }) {
  return route.p1 ? <Detail id={route.p1} /> : <List />;
}

function List() {
  const s = useWS();
  const [q, setQ] = useState(''), [sev, setSev] = useState<Severity | 'all'>('all'), [status, setStatus] = useState<InvStatus | 'all'>('all'), [sort, setSort] = useState<'updated' | 'severity' | 'created'>('updated');
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState('all'), [tag, setTag] = useState('all'), [within, setWithin] = useState<'any' | '1d' | '7d'>('any'), [onlyConflicts, setOnlyConflicts] = useState(false), [adv, setAdv] = useState(false);
  useEffect(() => { if (s.newInvRequest) { setOpen(true); clearNewInvestigationRequest(); } }, [s.newInvRequest]);
  const owners = useMemo(() => [...new Set(s.investigations.map((i) => i.owner))].sort(), [s.investigations]);
  const tags = useMemo(() => [...new Set(s.investigations.flatMap((i) => i.tags))].sort(), [s.investigations]);
  const conflictsOf = (id: string) => getAnalysis(id, s.evidence, s.assumptions, s.rerun).clusters.reduce((n, c) => n + c.contradictions.length, 0);
  const rank = { critical: 4, high: 3, medium: 2, low: 1 };
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return s.investigations
      .filter((i) => (sev === 'all' || i.severity === sev) && (status === 'all' || i.status === status) && (owner === 'all' || i.owner === owner) && (tag === 'all' || i.tags.includes(tag))
        && (within === 'any' || Date.now() - i.updatedAt <= (within === '1d' ? 86_400_000 : 604_800_000)) && (!onlyConflicts || conflictsOf(i.id) > 0) && (!t || `${i.id} ${i.title} ${i.description} ${i.tags.join(' ')} ${i.owner}`.toLowerCase().includes(t)))
      .sort((a, b) => sort === 'severity' ? rank[b.severity] - rank[a.severity] : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.investigations, s.evidence, s.assumptions, s.rerun, q, sev, status, sort, owner, tag, within, onlyConflicts]);
  const count = (x: Severity) => s.investigations.filter((i) => i.severity === x).length;

  return (
    <>
      <PageHeader title="Investigations" sub="Create, search and track cases. Each case owns its evidence and analysis."
        actions={<Btn variant="primary" onClick={() => setOpen(true)}><Plus size={16} />New investigation</Btn>} />
      <Panel className="mb-5">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_180px]">
          <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input aria-label="Search investigations" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by ID, title, tag, owner…" className="pl-9" /></div>
          <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as InvStatus | 'all')}><option value="all">All statuses</option>{STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}</Select>
          <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="updated">Recently updated</option><option value="severity">Severity</option><option value="created">Newest first</option></Select>
        </div>
        <div className="mt-3"><Btn size="sm" variant="subtle" aria-expanded={adv} onClick={() => setAdv(!adv)}>{adv ? 'Hide' : 'Show'} advanced filters{(owner !== 'all' || tag !== 'all' || within !== 'any' || onlyConflicts) && ' (active)'}</Btn></div>
        {adv && (
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            <Select label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="all">Any owner</option>{owners.map((o) => <option key={o} value={o}>{o}</option>)}</Select>
            <Select label="Tag" value={tag} onChange={(e) => setTag(e.target.value)}><option value="all">Any tag</option>{tags.map((t) => <option key={t} value={t}>#{t}</option>)}</Select>
            <Select label="Last updated" value={within} onChange={(e) => setWithin(e.target.value as typeof within)}><option value="any">Any time</option><option value="1d">Past 24 hours</option><option value="7d">Past 7 days</option></Select>
            <div className="flex items-end"><Chip active={onlyConflicts} onClick={() => setOnlyConflicts(!onlyConflicts)}>Has contradictions</Chip></div>
          </div>)}
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter by severity">
          <Chip active={sev === 'all'} onClick={() => setSev('all')} count={s.investigations.length}>All severities</Chip>
          {SEVERITY_ORDER.map((x) => <Chip key={x} active={sev === x} onClick={() => setSev(sev === x ? 'all' : x)} count={count(x)}>{x}</Chip>)}
        </div>
      </Panel>

      {s.investigations.length === 0 ? (
        <EmptyState icon={<Briefcase size={22} />} title="No investigations yet" body="Create your first investigation, or restore the demo cases from Settings."
          action={<div className="flex gap-2"><Btn variant="primary" onClick={() => setOpen(true)}>New investigation</Btn><Btn onClick={() => go('settings')}>Open settings</Btn></div>} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Search size={22} />} title="No investigations match" body="Try a different search term or clear the filters."
          action={<Btn onClick={() => { setQ(''); setSev('all'); setStatus('all'); setOwner('all'); setTag('all'); setWithin('any'); setOnlyConflicts(false); }}>Clear filters</Btn>} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((i) => {
            const ev = s.evidence.filter((e) => e.invId === i.id);
            const a = getAnalysis(i.id, s.evidence, s.assumptions, s.rerun);
            const conflicts = a.clusters.reduce((n, c) => n + c.contradictions.length, 0);
            return (
              <li key={i.id}>
                <article className={`glass flex h-full flex-col rounded p-5 transition hover:border-cyan-echo/40 ${i.id === s.activeId ? 'ring-1 ring-cyan-echo/50' : ''}`}>
                  <div className="flex flex-wrap items-center gap-2"><Mono className="text-slate-400">{i.id}</Mono><SevBadge s={i.severity} /><StatusBadge s={i.status} />{i.isDemo && <DemoTag />}</div>
                  <h3 className="mt-3 text-base font-semibold text-white">{i.title}</h3>
                  <p className="mt-1.5 line-clamp-3 flex-1 text-sm text-slate-400">{i.description || <span className="italic text-slate-600">No description</span>}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">{i.tags.map((t) => <span key={t} className="rounded bg-white/5 px-1.5 py-0.5 text-[11px] text-slate-400">#{t}</span>)}</div>
                  <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-500">
                    <span>{ev.length} evidence · {conflicts} conflict{conflicts === 1 ? '' : 's'}</span><span>Updated {fmtAgo(i.updatedAt)}</span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Btn size="sm" variant="primary" className="flex-1" onClick={() => { setActive(i.id); go('investigations', i.id); }}>Open</Btn>
                    <Btn size="sm" onClick={() => { setActive(i.id); go('evidence'); }}><FileSearch size={14} />Evidence</Btn>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
      <NewInvestigationModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function Detail({ id }: { id: string }) {
  const s = useWS();
  const inv = s.investigations.find((i) => i.id === id);
  const [confirm, setConfirm] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  if (!inv) return (
    <EmptyState icon={<Briefcase size={22} />} title="Investigation not found" body={`No investigation with ID ${id} exists. It may have been deleted.`} action={<Btn variant="primary" onClick={() => go('investigations')}>Back to investigations</Btn>} />
  );
  const ev = s.evidence.filter((e) => e.invId === id);
  const a = getAnalysis(id, s.evidence, s.assumptions, s.rerun);
  const c = a.clusters[0];
  const active = s.activeId === id;
  const links = [
    { v: 'consistency' as const, l: 'Consistency Engine', i: <GitCompare size={15} /> }, { v: 'timeline' as const, l: 'Timeline', i: <Waypoints size={15} /> },
    { v: 'graph' as const, l: 'Evidence Graph', i: <Network size={15} /> }, { v: 'reports' as const, l: 'Report', i: <FileText size={15} /> },
  ];
  const dirty = notes !== null && notes !== inv.notes;
  return (
    <>
      <button type="button" onClick={() => go('investigations')} className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><ArrowLeft size={15} />All investigations</button>
      <PageHeader title={inv.title} sub={<span className="flex flex-wrap items-center gap-2"><Mono className="text-slate-400">{inv.id}</Mono><SevBadge s={inv.severity} /><StatusBadge s={inv.status} />{inv.isDemo && <DemoTag />}{active && <Badge tone="cyan"><CheckCircle2 size={11} />Active case</Badge>}</span>}
        actions={<>
          {!active && <Btn variant="primary" onClick={() => { setActive(id); toast('ok', `${id} is now the active investigation`); }}>Set as active</Btn>}
          <Btn variant="danger" onClick={() => setConfirm(true)}><Trash2 size={15} />{inv.isDemo ? 'Remove' : 'Delete'}</Btn>
        </>} />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="Case details" eyebrow="Overview">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{inv.description || <span className="italic text-slate-500">No description provided.</span>}</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Select label="Status" value={inv.status} onChange={(e) => { updateInvestigation(id, { status: e.target.value as InvStatus }); toast('ok', `Status set to ${STATUS_LABEL[e.target.value as InvStatus]}`); }}>
                {STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}</Select>
              <Select label="Severity" value={inv.severity} onChange={(e) => { updateInvestigation(id, { severity: e.target.value as Severity }); toast('ok', `Severity set to ${e.target.value}`); }}>
                {SEVERITY_ORDER.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</Select>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 sm:grid-cols-4">
              <Stat label="Owner" value={<span className="text-base">{inv.owner}</span>} />
              <Stat label="Created" value={<span className="text-sm font-normal">{fmtDateTime(inv.createdAt, s.settings.tz)}</span>} />
              <Stat label="Updated" value={<span className="text-sm font-normal">{fmtAgo(inv.updatedAt)}</span>} />
              <Stat label="Tags" value={<span className="text-sm font-normal">{inv.tags.join(', ') || 'none'}</span>} />
            </div>
          </Panel>

          <Panel title="Related evidence" eyebrow={`${ev.length} file${ev.length === 1 ? '' : 's'}`} actions={<Btn size="sm" onClick={() => { setActive(id); go('evidence'); }}><Plus size={14} />Add evidence</Btn>}>
            {ev.length === 0 ? <EmptyState icon={<FileSearch size={20} />} title="No evidence yet" body="Upload log files to start the analysis." action={<Btn variant="primary" onClick={() => { setActive(id); go('evidence'); }}>Upload evidence</Btn>} /> : (
              <ul className="divide-y divide-white/5">
                {ev.map((e) => (
                  <li key={e.id}><button type="button" onClick={() => { setActive(id); go('evidence', e.id); }} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 py-3 text-left hover:bg-white/[0.03]">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm text-white">{e.name}</span><span className="text-xs text-slate-500">{SOURCE_LABEL[e.sourceKind]} · {e.parsedLines} events · {fmtBytes(e.size)}</span></span>
                    <IntegrityBadge s={e.integrity} />
                  </button></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Analysis snapshot" eyebrow="Consistency engine">
            {c ? (<div className="space-y-3 text-sm">
              <Badge tone={c.verdict.level === 'consistent' ? 'emerald' : c.verdict.level === 'suspicious' ? 'rose' : 'amber'}>{c.verdict.level}</Badge>
              <p className="text-slate-300">{c.verdict.headline}</p>
              <div className="grid grid-cols-2 gap-3"><Stat label="Conflicts" value={a.clusters.reduce((n, x) => n + x.contradictions.length, 0)} /><Stat label="Consistency" value={c.score === null ? 'n/a' : `${c.score}%`} /></div>
            </div>) : <p className="text-sm text-slate-400">{ev.length ? 'No activity appears in two or more sources yet.' : 'Add evidence to run the analysis.'}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {links.map((l) => <Btn key={l.v} size="sm" onClick={() => { setActive(id); go(l.v); }}>{l.i}{l.l}</Btn>)}
            </div>
          </Panel>
          <Panel title="Case notes" eyebrow="Analyst">
            <Textarea aria-label="Case notes" value={notes ?? inv.notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observations, hypotheses, follow-ups…" />
            <div className="mt-3 flex justify-end"><Btn size="sm" variant="primary" disabled={!dirty} onClick={() => { updateInvestigation(id, { notes: notes ?? '' }); setNotes(null); toast('ok', 'Notes saved'); }}>Save notes</Btn></div>
          </Panel>
        </div>
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title={inv.isDemo ? 'Remove demo case?' : 'Delete investigation?'}>
        <p className="text-sm text-slate-300">{inv.isDemo ? `${id} is demo data. It will be hidden, and you can restore it from Settings.` : `This permanently deletes ${id}, its ${ev.length} evidence file(s) and confirmed findings from this browser. This cannot be undone.`}</p>
        <div className="mt-6 flex justify-end gap-2"><Btn onClick={() => setConfirm(false)}>Cancel</Btn><Btn variant="danger" onClick={() => { deleteInvestigation(id); setConfirm(false); go('investigations'); }}>{inv.isDemo ? 'Remove' : 'Delete'}</Btn></div>
      </Modal>
    </>
  );
}
