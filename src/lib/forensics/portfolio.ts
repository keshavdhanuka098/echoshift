import { getAnalysis, type WSState } from '../../store/workspace';
import type { Cluster, HypId } from './consistency';
import { suspiciousEventIds } from './graph';
import { SEVERITY_RANK, SOURCE_LABEL } from './sources';
import type { Severity, SourceKind } from './types';

export const THREAT_LABEL: Record<HypId | 'none' | 'insufficient', string> = {
  bypass: 'Auth bypass / intrusion', tamper: 'Log tampering', stale: 'Stale state / integration fault',
  gap: 'Monitoring blind spot', clock: 'Clock skew', none: 'No discrepancy', insufficient: 'Insufficient evidence',
};

export interface RecentEvent { id: string; ts: number; invId: string; title: string; detail: string; severity: Severity }
export interface Portfolio {
  total: number; active: number; suspicious: number; conflicts: number; critical: number;
  integrity: { verified: number; recorded: number; mismatch: number; total: number };
  threat: { id: string; label: string; count: number }[];
  recent: RecentEvent[];
  sourceReliability: { kind: SourceKind; label: string; value: number; files: number }[];
  corr: { kinds: SourceKind[]; cells: (number | null)[][] };
  perInv: { id: string; title: string; score: number | null; level: string }[];
}

export function portfolio(s: WSState): Portfolio {
  const susp = new Set<string>();
  const recent: RecentEvent[] = [];
  const threat = new Map<string, number>();
  const perInv: Portfolio['perInv'] = [];
  const kindOf = new Map(s.evidence.map((e) => [e.id, e.sourceKind]));
  const rel = new Map<SourceKind, number[]>();
  const pair = new Map<string, number[]>();
  let conflicts = 0;

  for (const e of s.evidence) (rel.get(e.sourceKind) ?? rel.set(e.sourceKind, []).get(e.sourceKind)!).push(getAnalysis(e.invId, s.evidence, s.assumptions, s.rerun).reliability[e.id]?.value ?? 0);

  for (const inv of s.investigations) {
    const ev = s.evidence.filter((e) => e.invId === inv.id);
    const a = getAnalysis(inv.id, s.evidence, s.assumptions, s.rerun);
    suspiciousEventIds(a, ev).forEach((id) => susp.add(id));
    const top: Cluster | undefined = a.clusters[0];
    for (const c of a.clusters) {
      conflicts += c.contradictions.length;
      c.contradictions.forEach((x) => recent.push({ id: x.id, ts: Math.max(x.a.ts, x.b.ts), invId: inv.id, title: x.title, severity: x.severity, detail: `${x.a.sourceName} vs ${x.b.sourceName}` }));
      c.missing.filter((m) => m.real).forEach((m) => recent.push({ id: m.id, ts: m.ts, invId: inv.id, title: m.title, severity: m.severity, detail: m.detail }));
      for (const m of c.matrix) if (m.score !== null) {
        const k = [kindOf.get(m.a)!, kindOf.get(m.b)!].sort().join('|');
        (pair.get(k) ?? pair.set(k, []).get(k)!).push(m.score);
      }
    }
    ev.forEach((e) => e.events.filter((x) => x.level === 'alert').forEach((x) => recent.push({ id: x.id, ts: x.ts, invId: inv.id, title: 'Log integrity event', detail: x.message, severity: 'high' })));
    const key = !top ? 'insufficient' : top.verdict.level === 'consistent' ? 'none' : top.hypotheses[0].id;
    threat.set(key, (threat.get(key) ?? 0) + 1);
    perInv.push({ id: inv.id, title: inv.title, score: top?.score ?? null, level: top?.verdict.level ?? 'none' });
  }

  const kinds = [...new Set(s.evidence.map((e) => e.sourceKind))].sort();
  const cells = kinds.map((a) => kinds.map((b) => {
    if (a === b) return 1;
    const v = pair.get([a, b].sort().join('|'));
    return v ? v.reduce((x, y) => x + y, 0) / v.length : null;
  }));
  const integ = { verified: 0, recorded: 0, mismatch: 0, total: s.evidence.length };
  s.evidence.forEach((e) => { integ[e.integrity]++; });

  return {
    total: s.investigations.length,
    active: s.investigations.filter((i) => i.status !== 'closed').length,
    suspicious: susp.size, conflicts,
    critical: s.investigations.filter((i) => i.severity === 'critical' && i.status !== 'closed').length,
    integrity: integ,
    threat: [...threat.entries()].map(([id, count]) => ({ id, label: THREAT_LABEL[id as keyof typeof THREAT_LABEL], count })).sort((a, b) => b.count - a.count),
    recent: recent.sort((a, b) => b.ts - a.ts || SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]).slice(0, 12),
    sourceReliability: [...rel.entries()].map(([kind, v]) => ({ kind, label: SOURCE_LABEL[kind], value: v.reduce((x, y) => x + y, 0) / v.length, files: v.length })).sort((a, b) => b.value - a.value),
    corr: { kinds, cells }, perInv,
  };
}

export interface Notif { id: string; text: string; sub: string; level: 'critical' | 'warn' | 'info'; at: number; invId?: string; view: string }
export function notifications(s: WSState): Notif[] {
  const out: Notif[] = [];
  for (const inv of s.investigations) {
    if (inv.status === 'closed') continue;
    const a = getAnalysis(inv.id, s.evidence, s.assumptions, s.rerun);
    const c = a.clusters[0];
    if (c?.verdict.level === 'suspicious') out.push({ id: `n:${inv.id}:susp`, text: `${inv.id}: elevated suspicion`, sub: 'Multiple independent indicators. Analyst validation required.', level: 'critical', at: inv.updatedAt, invId: inv.id, view: 'consistency' });
    else if (c?.verdict.level === 'inconsistent') out.push({ id: `n:${inv.id}:incon`, text: `${inv.id}: ${c.contradictions.length} contradiction${c.contradictions.length === 1 ? '' : 's'} detected`, sub: 'Cause undetermined. Not evidence of an attack by itself.', level: 'warn', at: inv.updatedAt, invId: inv.id, view: 'consistency' });
  }
  for (const e of s.evidence) if (e.integrity === 'mismatch') out.push({ id: `n:${e.id}:hash`, text: `Hash mismatch: ${e.name}`, sub: `${e.invId} · does not match its reference hash`, level: 'critical', at: e.ingestedAt, invId: e.invId, view: 'evidence' });
  for (const n of s.notices) out.push({ id: n.id, text: n.text, sub: n.invId ?? '', level: 'info', at: n.at, invId: n.invId, view: n.view ?? 'overview' });
  return out.sort((a, b) => b.at - a.at);
}
