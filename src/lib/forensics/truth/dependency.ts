/**
 * Evidence dependency model and contamination propagation.
 *
 * A Conclusion is a statement the investigation might assert. It carries
 *   support    : groups of evidence that jointly establish it. Within a group every file is REQUIRED (AND);
 *                across groups any one is enough (OR). Two groups from separate systems are independent support.
 *   challenges : groups of evidence that conflict with it.
 *
 * evaluate() turns that structure plus the current trust marks into one of four Truth Matrix categories:
 *   CONTRADICTED  a support group AND a challenge group are both still intact (a live conflict)
 *   UNKNOWN       forced unknown (ordering / coverage questions) or no support group is still intact.
 *                 Counter-evidence alone cannot establish the opposite, so it is listed as a limitation instead
 *   CORROBORATED  at least one direct group is intact and two or more intact groups come from different systems
 *                 (or one cross-source "joint" group does), all trusted. Unverified files never corroborate.
 *   OBSERVED      otherwise
 *
 * Nothing here is random or fitted: the same evidence and marks always give the same result.
 */
import type { Analysis } from '../consistency';
import { CLAIM_LABEL } from '../sources';
import type { EvidenceItem, LogEvent } from '../types';
import { CATEGORIES_DEF, categoriesOf } from './blindspots';
import type { TemporalModel, TIssue } from './temporal';
import { isCorroborating, isUsable, type Basis, type Category, type CategoryId, type TrustState } from './types';


export type ConclusionKind = 'authentication' | 'attribution' | 'data-activity' | 'audit' | 'presence' | 'session' | 'record' | 'integrity' | 'sequence' | 'ordering' | 'blind-spot';
export interface Group { id: string; label: string; evidenceIds: string[]; eventIds: string[]; mode: 'single' | 'joint'; strength: 'direct' | 'absence' }
export interface Conclusion {
  id: string; kind: ConclusionKind; basis: Basis; statement: string; question?: string;
  support: Group[]; challenges: Group[];
  forceUnknown?: string; hiddenWhenSupported?: boolean; independentOfMarks?: boolean;
  /** Conclusion that is a self-contained conflict (no supporting side): CONTRADICTED whenever a challenge group is intact. */
  challengeOnly?: boolean;
  /** Shown only while the named conclusion has lost all of its support (the other side of a conflict). */
  mirrorOf?: string;
  limitations: string[]; blockedBy: CategoryId[];
  ts: number; importance: number; eventIds: string[]; evidenceIds: string[]; issueIds: string[]; clusterSubject?: string;
}
export interface Evaluation { id: string; category: Category; holdS: Group[]; lostS: Group[]; holdC: Group[]; lostC: Group[]; unverifiedIds: string[]; visible: boolean }

const MAX_CONCLUSIONS = 400;
const utc = (ms: number) => `${new Date(ms).toISOString().slice(11, 19)} UTC`;
const alive = (g: Group, t: Record<string, TrustState>) => g.evidenceIds.every((id) => isUsable(t[id]?.status ?? 'trusted'));
const trusted = (g: Group, t: Record<string, TrustState>) => g.evidenceIds.every((id) => isCorroborating(t[id]?.status ?? 'trusted'));

/** Two evidence files are independent when they come from different systems (source kind + host). */
export const independenceKey = (evidence: EvidenceItem[]) => { const m = new Map(evidence.map((e) => [e.id, e.sourceName])); return (id: string) => m.get(id) ?? id; };

export function evaluate(c: Conclusion, trust: Record<string, TrustState>, indep: (id: string) => string): Evaluation {
  const holdS = c.support.filter((g) => alive(g, trust)), holdC = c.challenges.filter((g) => alive(g, trust));
  const unverifiedIds = [...new Set(holdS.flatMap((g) => g.evidenceIds).filter((id) => trust[id]?.status === 'unverified'))];
  const visible = c.hiddenWhenSupported ? holdS.length === 0 : true;
  const base = { id: c.id, holdS, lostS: c.support.filter((g) => !holdS.includes(g)), holdC, lostC: c.challenges.filter((g) => !holdC.includes(g)), unverifiedIds, visible };
  if (c.forceUnknown) return { ...base, category: 'UNKNOWN' };
  if (holdC.length && (holdS.length || c.challengeOnly)) return { ...base, category: 'CONTRADICTED' };
  if (!holdS.length) return { ...base, category: 'UNKNOWN' };
  const cg = holdS.filter((g) => trusted(g, trust)), keys = (g: Group) => new Set(g.evidenceIds.map(indep));
  let corro = cg.some((g) => g.strength === 'direct') && cg.some((g) => g.mode === 'joint' && keys(g).size >= 2);
  for (let i = 0; i < cg.length && !corro && cg.some((g) => g.strength === 'direct'); i++) for (let j = i + 1; j < cg.length; j++) {
    const a = keys(cg[i]), b = keys(cg[j]);
    if (a.size && b.size && ![...a].some((k) => b.has(k))) { corro = true; break; }
  }
  return { ...base, category: corro ? 'CORROBORATED' : 'OBSERVED' };
}

/* ------------------------------ building conclusions ------------------------------ */
interface R { e: LogEvent; ev: EvidenceItem }
export function buildConclusions(evidence: EvidenceItem[], analysis: Analysis, temporal: TemporalModel): Conclusion[] {
  const out: Conclusion[] = [];
  const recs: R[] = evidence.flatMap((ev) => ev.events.filter((e) => e.claim && e.claim !== 'log_integrity_event').map((e) => ({ e, ev })));
  const byEvent = new Map(recs.map((r) => [r.e.id, r]));
  const evOf = new Map(evidence.map((e) => [e.id, e]));
  const clusterOf = new Map<string, string>();
  analysis.clusters.forEach((c) => c.records.forEach((r) => clusterOf.set(r.eventId, c.id)));
  const consumed = new Set<string>();
  let gid = 0;
  const grp = (label: string, evidenceIds: string[], eventIds: string[], mode: Group['mode'] = 'single', strength: Group['strength'] = 'direct'): Group => ({ id: `G${++gid}`, label, evidenceIds: [...new Set(evidenceIds)], eventIds, mode, strength });
  const rg = (r: R, strength: Group['strength'] = 'direct') => grp(`${r.ev.sourceName}: ${CLAIM_LABEL[r.e.claim!]}`, [r.ev.id], [r.e.id], 'single', strength);
  const add = (c: Omit<Conclusion, 'evidenceIds' | 'issueIds' | 'limitations' | 'blockedBy' | 'eventIds'> & Partial<Pick<Conclusion, 'limitations' | 'blockedBy' | 'eventIds'>>) => {
    const groups = [...c.support, ...c.challenges];
    out.push({ limitations: [], blockedBy: [], issueIds: [], ...c, eventIds: c.eventIds ?? [...new Set(groups.flatMap((g) => g.eventIds))], evidenceIds: [...new Set(groups.flatMap((g) => g.evidenceIds))] });
  };
  const hasAudit = evidence.some((e) => e.sourceKind === 'audit');

  // authentication attempts ------------------------------------------------------------------------------------------
  const auth = recs.filter((r) => r.e.claim === 'auth_granted' || r.e.claim === 'auth_denied').sort((a, b) => a.e.ts - b.e.ts);
  const chains = new Map<string, R[][]>();
  for (const r of auth) {
    const key = r.e.actor ?? r.e.ip ?? '?', list = chains.get(key) ?? chains.set(key, []).get(key)!, tail = list[list.length - 1];
    if (tail && r.e.ts - tail[tail.length - 1].e.ts <= 10_000) tail.push(r); else list.push([r]);
  }
  for (const list of chains.values()) for (const G of list) {
    const t0 = G[0].e.ts, cl = G.map((r) => clusterOf.get(r.e.id)).find(Boolean);
    const near = (r: R) => (r.e.windowEnd !== undefined ? t0 >= r.e.ts && t0 <= r.e.windowEnd : Math.abs(r.e.ts - t0) <= 60_000);
    const absent = cl ? recs.filter((r) => r.e.claim === 'session_absent' && clusterOf.get(r.e.id) === cl && near(r)) : [];
    const present = cl ? recs.filter((r) => r.e.claim === 'session_present' && clusterOf.get(r.e.id) === cl && Math.abs(r.e.ts - t0) <= 60_000) : [];
    if (new Set([...G, ...absent, ...present].map((r) => r.ev.id)).size < 2) continue;
    [...G, ...absent, ...present].forEach((r) => consumed.add(r.e.id));
    const granted = G.filter((r) => r.e.claim === 'auth_granted'), denied = G.filter((r) => r.e.claim === 'auth_denied');
    const who = G[0].e.actor ?? 'The user';
    const valid = granted.length > 0;
    const sup = valid ? [...granted.map((r) => rg(r)), ...present.map((r) => rg(r))] : [...denied.map((r) => rg(r)), ...absent.map((r) => rg(r, 'absence'))];
    const cha = valid ? [...denied.map((r) => rg(r)), ...absent.map((r) => rg(r, 'absence'))] : [];
    add({
      id: `K-auth-${G[0].e.id}`, kind: 'authentication', basis: 'observed', ts: t0, importance: cha.length ? 10 : 5, clusterSubject: cl ? analysis.clusters.find((c) => c.id === cl)?.subject : undefined,
      question: `Was ${who}'s login at ${utc(t0)} valid?`, statement: `${who}'s login at ${utc(t0)} was ${valid ? 'valid' : 'rejected'}`, support: sup, challenges: cha,
      limitations: absent.length ? ['"No session observed" is absence of observation. Without sensor capture statistics it is weaker than a positive record.'] : [],
      blockedBy: absent.length ? ['packet_capture', 'endpoint'] : ['endpoint'],
    });
    if (valid && cha.length) add({
      id: `K-authrej-${G[0].e.id}`, kind: 'authentication', basis: 'observed', ts: t0, importance: 8, mirrorOf: `K-auth-${G[0].e.id}`, clusterSubject: cl ? analysis.clusters.find((c) => c.id === cl)?.subject : undefined,
      statement: `${who}'s login at ${utc(t0)} was rejected`, support: [...denied.map((r) => rg(r)), ...absent.map((r) => rg(r, 'absence'))], challenges: [],
      limitations: ['Shown because the evidence that the login succeeded is no longer usable.'], blockedBy: ['endpoint'],
    });
  }

  // data activity, attribution, audit ----------------------------------------------------------------------------------
  const rels = analysis.clusters.flatMap((c) => c.relations.map((r) => ({ c, r })));
  const cons = analysis.clusters.flatMap((c) => c.contradictions.map((x) => ({ c, x })));
  const missing = analysis.clusters.flatMap((c) => c.missing.filter((m) => m.real).map((m) => ({ c, m })));
  const auditRecs = recs.filter((r) => r.e.claim === 'audit_entry' && r.ev.sourceKind === 'audit');
  const seqGaps = temporal.issues.filter((i) => i.kind === 'sequence-gap');
  for (const d of recs.filter((r) => r.e.claim === 'data_access' || r.e.claim === 'data_change')) {
    consumed.add(d.e.id);
    const t = d.e.ts;
    const matched = auditRecs.filter((a) => Math.abs(a.e.ts - t) <= 30_000 && (!d.e.record || !a.e.record || d.e.record === a.e.record));
    const timeOnly = matched.filter((a) => !d.e.record || !a.e.record);
    matched.forEach((a) => consumed.add(a.e.id));
    const lim: string[] = [];
    if (timeOnly.length) lim.push('The audit entry was matched on time alone (no record ID on one side), so the link is weak.');
    if (!hasAudit) lim.push('No audit trail was supplied: nothing independent of this source records the activity.');
    add({
      id: `K-data-${d.e.id}`, kind: 'data-activity', basis: 'observed', ts: t, importance: d.e.claim === 'data_change' ? 8 : 6, support: [rg(d), ...matched.map((a) => rg(a))], challenges: [],
      statement: `${CLAIM_LABEL[d.e.claim!]} at ${utc(t)}: "${d.e.message}" (${d.ev.sourceName})`, limitations: lim, blockedBy: matched.length ? ['endpoint'] : ['audit', 'endpoint'],
    });

    const gr = rels.filter((x) => x.r.rule === 'grant-then-access' && x.r.b.eventId === d.e.id);
    const ch = cons.filter((x) => (x.x.rule === 'access-after-denial' || x.x.rule === 'access-no-session') && x.x.a.eventId === d.e.id);
    if (gr.length || ch.length) {
      const who = d.e.actor ?? 'the session user';
      add({
        id: `K-attr-${d.e.id}`, kind: 'attribution', basis: 'inferred', ts: t, importance: ch.length ? 9 : 5, clusterSubject: (gr[0] ?? ch[0]).c.subject,
        question: `Was this activity performed under ${who}'s authenticated session?`, statement: `"${d.e.message}" at ${utc(t)} was performed under ${who}'s authenticated session`,
        support: gr.map((x) => grp(`Login (${x.r.a.sourceName}) precedes activity (${x.r.b.sourceName})`, [x.r.a.evidenceId, x.r.b.evidenceId], [x.r.a.eventId, x.r.b.eventId], 'joint')),
        challenges: ch.map((x) => grp(`${x.x.title} (${x.x.b.sourceName})`, [x.x.a.evidenceId, x.x.b.evidenceId], [x.x.a.eventId, x.x.b.eventId], 'joint', x.x.rule === 'access-no-session' ? 'absence' : 'direct')),
        limitations: ['Attribution is inferred from session context. A service account or forged token could produce the same records.'], blockedBy: ['endpoint', 'packet_capture'],
      });
    }
    const miss = missing.find((x) => x.m.id === `M-audit-${d.e.id}`);
    if (miss) {
      const auditIds = evidence.filter((e) => e.sourceKind === 'audit').map((e) => e.id);
      const gap = seqGaps.find((g) => auditIds.includes(g.evidenceIds[0]) && g.start <= t && g.end >= t);
      add({
        id: `K-audit-${d.e.id}`, kind: 'audit', basis: 'inferred', ts: t, importance: 9, clusterSubject: miss.c.subject,
        question: `Was this activity written to the audit trail?`, statement: `No audit entry was ever written for "${d.e.message}" at ${utc(t)}`,
        support: [grp('Audit trail has no entry within 30 s', [...auditIds, d.ev.id], [d.e.id], 'joint', 'absence')], challenges: [],
        forceUnknown: gap ? `The audit trail skips ${gap.title.split(' ')[0]} entries across this moment. The entry may never have been written, or may have been deleted: the evidence cannot tell which.` : undefined,
        limitations: gap ? [] : ['Absence of an audit entry is inferred from the files supplied; it does not rule out an entry stored elsewhere.'], blockedBy: ['audit'],
      });
    }
  }

  // presence + session conflicts --------------------------------------------------------------------------------------
  for (const { c, x } of cons) {
    if (x.rule === 'physical-remote') {
      const a = byEvent.get(x.a.eventId), b = byEvent.get(x.b.eventId); if (!a || !b) continue;
      consumed.add(a.e.id); consumed.add(b.e.id);
      add({ id: `K-pres-${a.e.id}`, kind: 'presence', basis: 'inferred', ts: b.e.ts, importance: 7, clusterSubject: c.subject,
        question: `Whose session was the VPN connection from ${b.e.ip ?? 'the remote address'}?`, statement: `The VPN session from ${b.e.ip ?? 'the remote address'} (${utc(b.e.ts)}) belonged to ${b.e.actor ?? 'the named user'}`,
        support: [rg(b)], challenges: [grp(`${a.ev.sourceName}: same user badged in at ${utc(a.e.ts)}`, [a.ev.id], [a.e.id])],
        limitations: ['A user can legitimately badge in and use a VPN from a personal device. This is a conflict to explain, not a finding of misuse.'], blockedBy: ['endpoint', 'dns'] });
    } else if (x.rule === 'session-conflict') {
      const a = byEvent.get(x.a.eventId), b = byEvent.get(x.b.eventId); if (!a || !b) continue;
      consumed.add(a.e.id); consumed.add(b.e.id);
      add({ id: `K-sess-${a.e.id}`, kind: 'session', basis: 'observed', ts: a.e.ts, importance: 6, clusterSubject: c.subject, question: 'Did a session exist?', statement: `A session was active at ${utc(a.e.ts)}`,
        support: [rg(a)], challenges: [rg(b, 'absence')], limitations: ['The counter-evidence is absence of observation.'], blockedBy: ['packet_capture'] });
    }
  }

  // everything else that was recorded --------------------------------------------------------------------------------
  for (const r of recs) {
    if (consumed.has(r.e.id) || r.e.claim === 'audit_entry') continue;
    const c = r.e.claim!;
    add({ id: `K-rec-${r.e.id}`, kind: 'record', basis: 'observed', ts: r.e.ts, importance: c === 'auth_denied' ? 4 : c === 'session_absent' ? 3 : 2,
      statement: `${r.ev.sourceName} recorded ${CLAIM_LABEL[c].toLowerCase()}${r.e.actor ? ` for ${r.e.actor}` : ''}${r.e.ip ? ` (${r.e.ip})` : ''} at ${utc(r.e.ts)}`,
      support: [rg(r)], challenges: [], limitations: c === 'session_absent' ? ['This is what the sensor reported. It does not prove no session existed.'] : ['Only one source records this, so it is not independently corroborated.'] });
  }

  // integrity + file-level temporal findings --------------------------------------------------------------------------
  for (const ev of evidence) if (ev.integrity === 'mismatch') add({
    id: `K-hash-${ev.id}`, kind: 'integrity', basis: 'observed', ts: ev.ingestedAt, importance: 9, independentOfMarks: true,
    statement: `${ev.name} does not match its reference SHA-256`, support: [grp('SHA-256 comparison', [], [])], challenges: [],
    limitations: ['A mismatch shows this copy differs from the reference. It does not show who changed it, when, or whether the reference itself is right.'],
  });
  const fileIssue = (i: TIssue, kind: ConclusionKind, basis: Basis, imp: number) => add({
    id: `K-${i.id}`, kind, basis, ts: i.start, importance: imp, statement: i.title.includes(':') ? i.title : `${evOf.get(i.evidenceIds[0])?.name ?? i.evidenceIds[0]}: ${i.title}`, support: [grp(i.title, i.evidenceIds.slice(0, 1), i.eventIds, 'single')], challenges: [], limitations: [i.detail],
  });
  for (const i of temporal.issues) {
    if (i.kind === 'sequence-gap' || i.kind === 'rotation' || i.kind === 'sequence-time') fileIssue(i, 'sequence', 'observed', 9);
    else if (i.kind === 'duplicate' && i.severity === 'medium') fileIssue(i, 'sequence', 'observed', 6);
    else if (i.kind === 'time-gap') fileIssue(i, 'sequence', 'observed', 5);
    else if (i.kind === 'causal-violation' || i.kind === 'post-session') add({
      id: `K-${i.id}`, kind: 'ordering', basis: 'inferred', ts: i.start, importance: 9, statement: i.kind === 'post-session' ? 'Activity occurred only while its session was open' : 'These records are in their expected causal order',
      support: [], challenges: [grp(i.title, i.evidenceIds, i.eventIds, 'joint')], challengeOnly: true, limitations: [i.detail],
    });
    else if (i.kind === 'order-indeterminate') add({
      id: `K-${i.id}`, kind: 'ordering', basis: 'inferred', ts: i.start, importance: 7, question: 'Which record came first?', statement: 'Timestamps establish which of two related records happened first',
      support: [grp(i.title, i.evidenceIds, i.eventIds, 'joint')], challenges: [], forceUnknown: i.detail, limitations: [],
    });
    else if ((i.kind === 'clock-offset' || i.kind === 'clock-drift' || (i.kind === 'timezone' && i.severity === 'high')) && i.evidenceIds.length === 2) add({
      id: `K-${i.id}`, kind: 'ordering', basis: 'inferred', ts: i.start, importance: 7, statement: i.title, support: [grp(i.title, i.evidenceIds, i.eventIds, 'joint')], challenges: [], limitations: [i.detail],
    });
  }

  // coverage: one conclusion per category ------------------------------------------------------------------------------
  for (const d of CATEGORIES_DEF) {
    const providers = evidence.filter((e) => categoriesOf(e).includes(d.id));
    add({
      id: `K-cov-${d.id}`, kind: 'blind-spot', basis: 'inferred', ts: 0, importance: 3, question: d.cannotEstablish[0], statement: d.cannotEstablish[0], blockedBy: [d.id], hiddenWhenSupported: true,
      support: providers.map((e) => grp(`${e.name}`, [e.id], [], 'single')), challenges: [],
      forceUnknown: providers.length ? undefined : `No ${d.label.toLowerCase()} were supplied.`, limitations: d.cannotEstablish.slice(1),
    });
  }

  // timing caveats attached to each conclusion ------------------------------------------------------------------------
  for (const c of out) {
    if (c.kind === 'ordering' || c.kind === 'sequence') continue;
    const ev = new Set(c.eventIds);
    for (const i of temporal.issues) {
      if (!['out-of-order', 'order-indeterminate', 'causal-violation', 'clock-offset', 'clock-drift', 'post-session'].includes(i.kind)) {
        if (i.kind === 'timezone' && i.severity !== 'low' && i.eventIds.length === 0 && i.evidenceIds.some((id) => c.evidenceIds.includes(id))) { c.limitations.push(`Timing: ${i.title}. ${i.detail}`); c.issueIds.push(i.id); }
        continue;
      }
      if (i.eventIds.some((id) => ev.has(id))) { c.limitations.push(`Timing: ${i.title}`); c.issueIds.push(i.id); }
    }
  }
  const keep = out.filter((c) => c.kind === 'blind-spot' || c.independentOfMarks);
  const rest = out.filter((c) => !keep.includes(c)).sort((a, b) => b.importance - a.importance || a.ts - b.ts).slice(0, MAX_CONCLUSIONS);
  return [...rest, ...keep];
}

/* ------------------------------ propagation ------------------------------ */
export type Effect = 'unaffected' | 'changed' | 'preserved';
export interface ConclusionImpact { id: string; effect: Effect; from: Category; to: Category; lostGroups: Group[]; preservedBy: string[]; touchedBy: string[] }
export interface PropagationSummary { changed: number; lostSupport: number; downgraded: number; challengeRemoved: number; preserved: number; unaffected: number }
export interface Propagation { baseline: Record<string, Evaluation>; current: Record<string, Evaluation>; impacts: Record<string, ConclusionImpact>; summary: PropagationSummary }

const evalAll = (cs: Conclusion[], t: Record<string, TrustState>, indep: (id: string) => string): Record<string, Evaluation> => {
  const out: Record<string, Evaluation> = Object.fromEntries(cs.map((c) => [c.id, evaluate(c, t, indep)]));
  for (const c of cs) if (c.mirrorOf && out[c.mirrorOf]) out[c.id] = { ...out[c.id], visible: out[c.id].visible && out[c.mirrorOf].holdS.length === 0 };
  return out;
};

/** Re-evaluates every conclusion under `baseTrust` (automatic trust only) and `trust` (with analyst marks) and diffs them. */
export function propagate(cs: Conclusion[], baseTrust: Record<string, TrustState>, trust: Record<string, TrustState>, indep: (id: string) => string): Propagation {
  const baseline = evalAll(cs, baseTrust, indep), current = evalAll(cs, trust, indep);
  const changedEv = new Set(Object.keys(trust).filter((id) => trust[id].status !== baseTrust[id]?.status));
  const impacts: Record<string, ConclusionImpact> = {};
  const s: PropagationSummary = { changed: 0, lostSupport: 0, downgraded: 0, challengeRemoved: 0, preserved: 0, unaffected: 0 };
  for (const c of cs) {
    const b = baseline[c.id], n = current[c.id];
    const touchedBy = [...new Set([...c.support, ...c.challenges].flatMap((g) => g.evidenceIds).filter((id) => changedEv.has(id)))];
    const effect: Effect = !touchedBy.length ? 'unaffected' : b.category !== n.category ? 'changed' : 'preserved';
    impacts[c.id] = { id: c.id, effect, from: b.category, to: n.category, touchedBy, lostGroups: [...n.lostS, ...n.lostC].filter((g) => g.evidenceIds.some((id) => changedEv.has(id) && !isUsable(trust[id].status))), preservedBy: effect === 'preserved' ? [...new Set([...n.holdS, ...n.holdC].flatMap((g) => g.evidenceIds))] : [] };
    if (!n.visible && !b.visible) continue;
    s[effect === 'changed' ? 'changed' : effect]++;
    if (effect === 'changed') {
      if (n.category === 'UNKNOWN') s.lostSupport++;
      else if (b.category === 'CORROBORATED') s.downgraded++;
      else if (b.category === 'CONTRADICTED') s.challengeRemoved++;
    }
  }
  return { baseline, current, impacts, summary: s };
}

/** How many conclusions rely on each evidence file, and how many would change category if that file alone became compromised. */
export function blastRadius(cs: Conclusion[], trust: Record<string, TrustState>, indep: (id: string) => string, evidenceIds: string[]) {
  const now = evalAll(cs, trust, indep);
  const out: Record<string, { depends: number; wouldChange: number; wouldLoseSupport: number }> = {};
  for (const id of evidenceIds) {
    const t2 = { ...trust, [id]: { status: 'compromised' as const, origin: 'analyst' as const, reason: 'what-if' } };
    let depends = 0, wouldChange = 0, wouldLoseSupport = 0;
    for (const c of cs) {
      if (!now[c.id].visible || c.independentOfMarks) continue;
      if (![...c.support, ...c.challenges].some((g) => g.evidenceIds.includes(id))) continue;
      depends++;
      const e = evaluate(c, t2, indep);
      if (e.category !== now[c.id].category) { wouldChange++; if (e.category === 'UNKNOWN') wouldLoseSupport++; }
    }
    out[id] = { depends, wouldChange, wouldLoseSupport };
  }
  return out;
}

/** Category this conclusion would take if one named evidence file were excluded (everything else unchanged). */
export const categoryWithout = (c: Conclusion, trust: Record<string, TrustState>, indep: (id: string) => string, evidenceId: string): Category =>
  evaluate(c, { ...trust, [evidenceId]: { status: 'compromised', origin: 'analyst', reason: 'what-if' } }, indep).category;


