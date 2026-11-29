import type { Analysis } from './consistency';
import { CLAIM_SHORT, SOURCE_LABEL } from './sources';
import type { EvidenceItem } from './types';

export type NodeKind = 'user' | 'device' | 'service' | 'transaction' | 'ip' | 'evidence';
export interface GNode { id: string; kind: NodeKind; label: string; sub?: string; suspicious: boolean; evidenceIds: string[]; eventIds: string[]; x: number; y: number }
export interface GEdge { id: string; source: string; target: string; label: string; suspicious: boolean; eventIds: string[]; evidenceIds: string[] }
export interface EvGraph { nodes: GNode[]; edges: GEdge[]; path: { nodes: Set<string>; edges: Set<string> } | null; truncated: boolean }

export const KIND_LABEL: Record<NodeKind, string> = { user: 'Users', device: 'Devices', service: 'Services', transaction: 'Transactions', ip: 'IP addresses', evidence: 'Evidence records' };
const COL: Record<NodeKind, number> = { user: 0, device: 0, ip: 1, service: 2, transaction: 3, evidence: 4 };
const MAX_EVENTS = 2000;

export function suspiciousEventIds(analysis: Analysis, evidence: EvidenceItem[]): Set<string> {
  const s = new Set<string>();
  for (const c of analysis.clusters) {
    for (const x of c.contradictions) { s.add(x.a.eventId); s.add(x.b.eventId); }
    for (const m of c.missing) if (m.real) {
      const id = m.id.replace('M-audit-', ''); s.add(id);
    }
  }
  for (const e of evidence) for (const ev of e.events) if (ev.level === 'alert') s.add(ev.id);
  return s;
}

export function buildGraph(evidence: EvidenceItem[], analysis: Analysis): EvGraph {
  const sus = suspiciousEventIds(analysis, evidence);
  const nodes = new Map<string, GNode>();
  const edges = new Map<string, GEdge>();
  let count = 0, truncated = false;

  const node = (id: string, kind: NodeKind, label: string, evId: string, eventId?: string, sub?: string) => {
    let n = nodes.get(id);
    if (!n) { n = { id, kind, label, sub, suspicious: false, evidenceIds: [], eventIds: [], x: 0, y: 0 }; nodes.set(id, n); }
    if (!n.evidenceIds.includes(evId)) n.evidenceIds.push(evId);
    if (eventId && n.eventIds.length < 50) n.eventIds.push(eventId);
    if (eventId && sus.has(eventId)) n.suspicious = true;
    return n;
  };
  const edge = (s: string, t: string, label: string, evId: string, eventId: string) => {
    const id = `${s}→${t}:${label}`;
    let e = edges.get(id);
    if (!e) { e = { id, source: s, target: t, label, suspicious: false, eventIds: [], evidenceIds: [] }; edges.set(id, e); }
    if (e.eventIds.length < 50) e.eventIds.push(eventId);
    if (!e.evidenceIds.includes(evId)) e.evidenceIds.push(evId);
    if (sus.has(eventId)) e.suspicious = true;
  };

  for (const ev of evidence) {
    const evNode = `ev:${ev.id}`;
    node(evNode, 'evidence', ev.name, ev.id, undefined, `${SOURCE_LABEL[ev.sourceKind]} · ${ev.integrity}`);
    if (ev.integrity === 'mismatch') nodes.get(evNode)!.suspicious = true;
    for (const e of ev.events) {
      if (count >= MAX_EVENTS) { truncated = true; break; }
      if (!e.actor && !e.ip && !e.record && !e.device) continue;
      count++;
      const host = e.host ?? ev.name;
      const svc = `svc:${host}`;
      node(svc, 'service', host, ev.id, e.id, SOURCE_LABEL[ev.sourceKind]);
      edge(evNode, svc, 'records', ev.id, e.id);
      if (e.actor) node(`user:${e.actor}`, 'user', e.actor, ev.id, e.id);
      if (e.ip) node(`ip:${e.ip}`, 'ip', e.ip, ev.id, e.id);
      if (e.device) node(`dev:${e.device}`, 'device', e.device, ev.id, e.id);
      if (e.record) node(`tx:${e.record}`, 'transaction', e.record, ev.id, e.id);
      if (e.actor && e.ip) edge(`user:${e.actor}`, `ip:${e.ip}`, 'used', ev.id, e.id);
      if (e.ip) edge(`ip:${e.ip}`, svc, 'connected', ev.id, e.id);
      if (e.device && e.actor) edge(`dev:${e.device}`, `user:${e.actor}`, 'operated by', ev.id, e.id);
      if (e.actor && e.claim) edge(`user:${e.actor}`, svc, CLAIM_SHORT[e.claim], ev.id, e.id);
      if (e.record) edge(svc, `tx:${e.record}`, e.claim ? CLAIM_SHORT[e.claim] : 'touched', ev.id, e.id);
    }
  }

  // layout: one column per kind, centred vertically
  const cols = new Map<number, GNode[]>();
  [...nodes.values()].sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind.localeCompare(b.kind)))
    .forEach((n) => { const c = COL[n.kind]; (cols.get(c) ?? cols.set(c, []).get(c)!).push(n); });
  const GAP = 96;
  cols.forEach((list, c) => list.forEach((n, i) => { n.x = c * 300; n.y = (i - (list.length - 1) / 2) * GAP; }));

  const nl = [...nodes.values()], el = [...edges.values()];
  return { nodes: nl, edges: el, path: suspiciousPath(nl, el), truncated };
}

/** Cheapest route from a user to a transaction, preferring suspicious links (Dijkstra, cost 1 vs 4). */
function suspiciousPath(nodes: GNode[], edges: GEdge[]) {
  const starts = nodes.filter((n) => n.kind === 'user' && n.suspicious);
  const goals = new Set(nodes.filter((n) => n.kind === 'transaction' && n.suspicious).map((n) => n.id));
  if (!starts.length || !goals.size) return null;
  const adj = new Map<string, { to: string; e: GEdge }[]>();
  edges.filter((e) => !e.id.includes(':records')).forEach((e) => {
    (adj.get(e.source) ?? adj.set(e.source, []).get(e.source)!).push({ to: e.target, e });
    (adj.get(e.target) ?? adj.set(e.target, []).get(e.target)!).push({ to: e.source, e });
  });
  let best: { cost: number; nodes: string[]; edges: string[] } | null = null;
  for (const s of starts) {
    const dist = new Map<string, number>([[s.id, 0]]);
    const prev = new Map<string, { n: string; e: string }>();
    const todo = new Set<string>([s.id]);
    while (todo.size) {
      let u = '', d = Infinity;
      for (const t of todo) if (dist.get(t)! < d) { d = dist.get(t)!; u = t; }
      todo.delete(u);
      if (goals.has(u)) {
        const ns = [u], es: string[] = [];
        let c = u;
        while (prev.has(c)) { const p = prev.get(c)!; es.push(p.e); ns.push(p.n); c = p.n; }
        if (!best || d < best.cost) best = { cost: d, nodes: ns, edges: es };
        break;
      }
      for (const { to, e } of adj.get(u) ?? []) {
        const nd = d + (e.suspicious ? 1 : 4);
        if (nd < (dist.get(to) ?? Infinity)) { dist.set(to, nd); prev.set(to, { n: u, e: e.id }); todo.add(to); }
      }
    }
  }
  return best ? { nodes: new Set(best.nodes), edges: new Set(best.edges) } : null;
}
