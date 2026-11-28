import { Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node, type NodeChange, type NodeProps, type OnNodesChange } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertTriangle, FileText, Globe, Laptop, Maximize2, Network, Receipt, Server, User } from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import { Badge, Btn, Chip, EmptyState, Input, Mono, PageHeader, Panel, cx } from '../components/dash/kit';
import { fmtDateTime } from '../lib/forensics/format';
import { buildGraph, KIND_LABEL, type GNode, type NodeKind } from '../lib/forensics/graph';
import { go, type WRoute } from '../hooks/useWorkspaceRoute';
import { NoCase, NoEvidence, useCase } from './common';

const KIND_STYLE: Record<NodeKind, { color: string; icon: React.ReactNode }> = {
  user: { color: '#E6A23C', icon: <User size={15} /> }, device: { color: '#7C94AF', icon: <Laptop size={15} /> }, service: { color: '#7C94AF', icon: <Server size={15} /> },
  transaction: { color: '#E6A23C', icon: <Receipt size={15} /> }, ip: { color: '#42B883', icon: <Globe size={15} /> }, evidence: { color: '#94A3B8', icon: <FileText size={15} /> },
};
const ALL_KINDS = Object.keys(KIND_STYLE) as NodeKind[];

interface NData extends Record<string, unknown> { g: GNode; selected: boolean; dim: boolean; onPath: boolean }
type FNode = Node<NData, 'ev'>;

const EvNode = memo(function EvNode({ data }: NodeProps<FNode>) {
  const { g, selected, dim, onPath } = data;
  const st = KIND_STYLE[g.kind];
  return (
    <div className={cx('w-[190px] rounded-xl border bg-[#101720] px-3 py-2.5 shadow-lg transition', dim && 'opacity-25', selected && 'ring-2 ring-white', g.suspicious || onPath ? 'border-rose-400/70' : 'border-white/15')}
      style={{ boxShadow: onPath ? '0 0 22px -4px rgba(244,63,94,.7)' : undefined }}>
      <Handle type="target" position={Position.Left} className="!h-1.5 !w-1.5 !border-0 !bg-slate-500" />
      <div className="flex items-center gap-2"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ background: `${st.color}22`, color: st.color }}>{st.icon}</span>
        <div className="min-w-0"><p className="truncate text-[13px] font-medium text-white" title={g.label}>{g.label}</p><p className="truncate font-mono text-[10px] uppercase tracking-wider text-slate-500">{g.kind}{g.sub ? ` · ${g.sub}` : ''}</p></div></div>
      {(g.suspicious || onPath) && <p className="mt-1.5 flex items-center gap-1 text-[10px] text-rose-300"><AlertTriangle size={10} />{onPath ? 'on suspicious path' : 'involved in a finding'}</p>}
      <Handle type="source" position={Position.Right} className="!h-1.5 !w-1.5 !border-0 !bg-slate-500" />
    </div>
  );
});
const nodeTypes = { ev: EvNode };

export default function EvidenceGraph({ route }: { route: WRoute }) {
  void route;
  return <ReactFlowProvider><Inner /></ReactFlowProvider>;
}

function Inner() {
  const { s, inv, ev, analysis } = useCase();
  const g = useMemo(() => buildGraph(ev, analysis), [ev, analysis]);
  const [kinds, setKinds] = useState<Set<NodeKind>>(new Set(ALL_KINDS));
  const [onlySus, setOnlySus] = useState(false), [showPath, setShowPath] = useState(true), [q, setQ] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>({});
  const rf = useReactFlow();

  const visible = useMemo(() => new Set(g.nodes.filter((n) => kinds.has(n.kind) && (!onlySus || n.suspicious || g.path?.nodes.has(n.id))).map((n) => n.id)), [g, kinds, onlySus]);
  const term = q.trim().toLowerCase();
  const neighbors = useMemo(() => {
    const m = new Map<string, Set<string>>();
    g.edges.forEach((e) => { (m.get(e.source) ?? m.set(e.source, new Set()).get(e.source)!).add(e.target); (m.get(e.target) ?? m.set(e.target, new Set()).get(e.target)!).add(e.source); });
    return m;
  }, [g]);

  const nodes: FNode[] = useMemo(() => g.nodes.filter((n) => visible.has(n.id)).map((n) => {
    const rel = selId ? n.id === selId || neighbors.get(selId)?.has(n.id) : true;
    const match = term ? `${n.label} ${n.sub ?? ''}`.toLowerCase().includes(term) : true;
    return { id: n.id, type: 'ev', position: pos[n.id] ?? { x: n.x, y: n.y }, data: { g: n, selected: n.id === selId, dim: !rel || !match, onPath: showPath && !!g.path?.nodes.has(n.id) } };
  }), [g, visible, selId, neighbors, term, pos, showPath]);

  const edges: Edge[] = useMemo(() => g.edges.filter((e) => visible.has(e.source) && visible.has(e.target)).map((e) => {
    const hot = selId ? e.source === selId || e.target === selId : false;
    const path = showPath && g.path?.edges.has(e.id);
    const dim = selId ? !hot : false;
    const color = path ? '#E05252' : e.suspicious ? '#7C94AF' : hot ? '#E6A23C' : '#475569';
    return {
      id: e.id, source: e.source, target: e.target, animated: !!path, label: hot || path || e.suspicious ? e.label : undefined,
      style: { stroke: color, strokeWidth: path ? 3 : hot ? 2.2 : 1.3, strokeDasharray: e.suspicious && !path ? '6 4' : undefined, opacity: dim ? 0.12 : 1 },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 }, labelStyle: { fontSize: 10, fill: '#cbd5e1' }, labelBgStyle: { fill: '#0B1118' }, labelBgPadding: [4, 2] as [number, number],
    };
  }), [g, visible, selId, showPath]);

  const onNodesChange: OnNodesChange<FNode> = useCallback((changes) => {
    Array.from(changes as unknown as ArrayLike<NodeChange<FNode>>).forEach((c) => { if (c.type === 'position' && c.position) setPos((p) => ({ ...p, [c.id]: c.position! })); });
  }, []);

  if (!inv) return <NoCase />;
  if (!ev.length) return <><PageHeader title="Evidence Graph" /><NoEvidence what="The graph" /></>;
  if (g.nodes.length <= ev.length) return <><PageHeader title="Evidence Graph" /><EmptyState icon={<Network size={22} />} title="No entities found" body="The evidence contains no users, IP addresses, devices or record IDs to connect. Logs with fields like user=, ip=, session= or record= produce a graph." action={<Btn variant="primary" onClick={() => go('evidence')}>Review evidence</Btn>} /></>;

  const sel = g.nodes.find((n) => n.id === selId) ?? null;
  const rels = sel ? g.edges.filter((e) => e.source === sel.id || e.target === sel.id) : [];
  const toggleKind = (k: NodeKind) => setKinds((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const select = (id: string | null) => { setSelId(id); if (id) rf.fitView({ nodes: [{ id }, ...[...(neighbors.get(id) ?? [])].map((x) => ({ id: x }))], duration: 500, padding: 0.5, maxZoom: 1.2 }); };

  return (
    <>
      <PageHeader title="Evidence Graph" sub="Users, devices, services, IP addresses, transactions and evidence records, connected by what the logs say. Select a node to see its relationships."
        actions={<Btn onClick={() => { setSelId(null); setPos({}); rf.fitView({ duration: 400, padding: 0.15 }); }}><Maximize2 size={15} />Reset view</Btn>} />
      <Panel className="mb-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter node types">
          {ALL_KINDS.map((k) => <Chip key={k} active={kinds.has(k)} onClick={() => toggleKind(k)} count={g.nodes.filter((n) => n.kind === k).length}><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: KIND_STYLE[k].color }} />{KIND_LABEL[k]}</Chip>)}
          <span className="mx-1 h-5 w-px bg-white/10" />
          <Chip active={onlySus} onClick={() => setOnlySus(!onlySus)}>Suspicious only</Chip>
          <Chip active={showPath} onClick={() => setShowPath(!showPath)}>{g.path ? 'Highlight suspicious path' : 'Suspicious path (none found)'}</Chip>
          <div className="ml-auto w-56"><Input aria-label="Find node" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find node…" /></div>
        </div>
        {g.truncated && <p className="mt-2 text-xs text-amber-300">Large evidence set: the graph shows the first 2,000 events only.</p>}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="glass h-[620px] overflow-hidden rounded" data-testid="graph-canvas">
          {nodes.length === 0 ? <div className="grid h-full place-items-center p-6"><EmptyState icon={<Network size={22} />} title="No nodes match the filters" action={<Btn onClick={() => { setKinds(new Set(ALL_KINDS)); setOnlySus(false); setQ(''); }}>Reset filters</Btn>} /></div> : (
            <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onNodeClick={(_, n) => select(n.id)} onPaneClick={() => setSelId(null)} onInit={() => setTimeout(() => rf.fitView({ padding: 0.15 }), 80)}
              fitView fitViewOptions={{ padding: 0.15 }} minZoom={0.15} maxZoom={2.5} proOptions={{ hideAttribution: true }} nodesConnectable={false} aria-label="Evidence graph">
              <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="rgba(255,255,255,.08)" />
              <Controls showInteractive={false} /><MiniMap style={{ width: 140, height: 90 }} pannable zoomable nodeColor={(n) => KIND_STYLE[(n.data as NData).g.kind].color} maskColor="rgba(8,11,18,.7)" />
            </ReactFlow>
          )}
        </div>

        <Panel title={sel ? sel.label : 'Details'} eyebrow={sel ? sel.kind : 'Evidence panel'} className="max-h-[620px] overflow-y-auto">
          {!sel ? (
            <div className="space-y-4 text-sm text-slate-400">
              <p>Select a node to highlight its relationships and see the evidence behind it.</p>
              <ul className="space-y-2 text-xs"><li className="flex items-center gap-2"><span className="h-0.5 w-8 bg-rose-500" />Suspicious path (user → transaction)</li><li className="flex items-center gap-2"><span className="h-0 w-8 border-t-2 border-dashed border-violet-echo" />Link involved in a finding</li><li className="flex items-center gap-2"><span className="h-0.5 w-8 bg-slate-600" />Ordinary relationship</li></ul>
              <p className="text-xs text-slate-500">{g.nodes.length} nodes · {g.edges.length} relationships{g.path ? ` · suspicious path of ${g.path.nodes.size} nodes` : ''}</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-2">{sel.suspicious ? <Badge tone="rose"><AlertTriangle size={11} />involved in a finding</Badge> : <Badge tone="emerald">no findings</Badge>}{g.path?.nodes.has(sel.id) && <Badge tone="rose">on suspicious path</Badge>}{sel.sub && <Badge>{sel.sub}</Badge>}</div>
              <div><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">Relationships ({rels.length})</p>
                <ul className="space-y-1.5">{rels.filter((r) => !r.id.includes(':records')).slice(0, 14).map((r) => {
                  const other = g.nodes.find((n) => n.id === (r.source === sel.id ? r.target : r.source))!;
                  return <li key={r.id}><button type="button" onClick={() => select(other.id)} className={cx('flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs hover:bg-white/5', r.suspicious ? 'border-violet-echo/40' : 'border-white/10')}>
                    <span className="font-mono text-slate-500">{r.source === sel.id ? '→' : '←'}</span><span className="min-w-0 flex-1"><span className="block truncate text-slate-200">{other.label}</span><span className="block truncate text-[10px] text-slate-500">{r.label}</span></span></button></li>;
                })}</ul></div>
              <div><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">Evidence records</p>
                <ul className="space-y-1.5">{sel.evidenceIds.map((id) => { const e = ev.find((x) => x.id === id); return e && <li key={id}><button type="button" onClick={() => go('evidence', id)} className="text-xs text-cyan-echo hover:underline">{e.name}</button></li>; })}</ul></div>
              {sel.eventIds.length > 0 && <div><p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">Events ({sel.eventIds.length})</p>
                <ul className="space-y-1.5">{sel.eventIds.slice(0, 6).map((id) => { const e = ev.flatMap((x) => x.events).find((x) => x.id === id); return e && <li key={id}><button type="button" onClick={() => go('evidence', e.evidenceId, e.id)} className="block w-full rounded-lg bg-white/[0.03] p-2 text-left hover:bg-white/[0.06]"><Mono className="text-slate-500">{fmtDateTime(e.ts, s.settings.tz, true)}</Mono><span className="block truncate text-xs text-slate-300">{e.message}</span></button></li>; })}</ul></div>}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
