/**
 * What-If Forensic Reconstruction engine.
 *
 * Takes one activity cluster from the consistency engine and tests four competing explanations against the evidence.
 * Every hypothesis lists the observations it EXPECTS to see. Each expectation is checked against real evidence and
 * labelled supporting, contradicting, or missing (cannot be checked with the evidence supplied).
 *
 * The score is a SIMULATED relative score: a softmax over weighted expectation outcomes with a uniform prior. The
 * weights are analyst-style heuristics, not fitted to labelled incidents, so the numbers are NOT statistically
 * calibrated probabilities. They rank explanations against each other; they do not measure the chance any one is true.
 */
import type { Cluster } from './consistency';
import type { Assumptions, EvidenceItem, SourceKind } from './types';

export type HId = 'H1' | 'H2' | 'H3' | 'H4';
export type ProbeId =
  | 'retryAccepted' | 'tsLag' | 'dataAfterDeny' | 'serviceAccountPath' | 'auditEntry' | 'integrityMismatch' | 'sequenceGap'
  | 'logRotation' | 'netNoSession' | 'sensorDrops' | 'authChainBroken' | 'appCacheFallback' | 'svcKeyAnomalous' | 'coverageGap' | 'externalRemote';
export type ProbeState = 'observed' | 'not_observed' | 'unknown' | 'na';
export type Verdict = 'supports' | 'contradicts' | 'missing';
export type Role = 'supports' | 'contradicts' | 'mixed' | 'neutral';

export interface ProbeResult {
  id: ProbeId; label: string; state: ProbeState;
  /** true when "not observed" is a direct measurement (e.g. a hash comparison) rather than absence from a partial log set */
  measured: boolean;
  evidenceIds: string[]; eventIds: string[]; note: string; origin: 'evidence' | 'analyst'; collect?: string;
}
export interface Expectation {
  probe: ProbeId; expect: 'present' | 'absent'; weight: number; text: string;
  state: ProbeState; verdict: Verdict; contribution: number; note: string;
  evidenceIds: string[]; eventIds: string[]; collect?: string; alsoExplainedBy: HId[];
}
export interface InferredStep { ts: number; text: string; basis: string }
export interface WIHypothesis {
  id: HId; title: string; summary: string; kind: 'benign' | 'malicious' | 'coverage';
  expectations: Expectation[];
  supporting: Expectation[]; contradicting: Expectation[]; missing: Expectation[];
  /** Simulated relative score, 0..1, sums to 1 across the four hypotheses. Not a calibrated probability. */
  score: number;
  /** Share of this hypothesis's expectation weight that could actually be checked with the evidence supplied. */
  coverage: number;
  alternatives: string[]; nextTests: string[]; inferred: InferredStep[];
  evidenceRoles: Record<string, Role>; eventRoles: Record<string, Role>;
}
export interface WhatIf {
  clusterId: string; subject: string; premise: string;
  probes: ProbeResult[]; hypotheses: WIHypothesis[];
  /** true when the cluster shows no discrepancy for the hypotheses to explain */
  nothingToExplain: boolean;
}

export const SCORE_DISCLOSURE = {
  badge: 'Simulated score',
  short: 'Simulated relative score, not a calibrated probability.',
  long: 'These scores come from hand-set weights applied to what the evidence does and does not show, normalised across the four listed explanations with a uniform starting prior. No labelled historical incidents were used to fit them, so a score of 60% does not mean there is a 60% chance the explanation is true. They are for ranking explanations against each other and deciding what to check next. The four explanations are neither exhaustive nor mutually exclusive. Absence of a record in a partial log set counts at half weight, and no explanation can fall below a 5% floor because evidence can always be incomplete.',
};

const K = 1.2;
const FLOOR_MIX = 0.2;
const CORE_KINDS: SourceKind[] = ['authentication', 'database', 'audit', 'network'];
const isPrivate = (ip?: string) => !!ip && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

/* ---------------------------------------------------------------- probes */
export function computeProbes(evidence: EvidenceItem[], c: Cluster, assumptions: Assumptions = {}): ProbeResult[] {
  const byKind = (k: SourceKind) => evidence.filter((e) => e.sourceKind === k);
  const recs = c.records;
  const denials = recs.filter((r) => r.claim === 'auth_denied');
  const acts = recs.filter((r) => r.claim === 'data_access' || r.claim === 'data_change');
  const absents = recs.filter((r) => r.claim === 'session_absent');
  const grants = recs.filter((r) => r.claim === 'auth_granted');
  const authEv = byKind('authentication'), auditEv = byKind('audit'), netEv = byKind('network');
  const has = (rule: string) => c.contradictions.find((x) => x.rule === rule);
  const names = (ids: string[]) => ids.map((id) => evidence.find((e) => e.id === id)?.name ?? id).join(', ');
  const out: ProbeResult[] = [];
  const add = (p: Omit<ProbeResult, 'evidenceIds' | 'eventIds' | 'origin' | 'measured'> & Partial<Pick<ProbeResult, 'evidenceIds' | 'eventIds' | 'origin' | 'measured'>>) =>
    out.push({ evidenceIds: [], eventIds: [], origin: 'evidence', measured: false, ...p });

  // retryAccepted: a later accepted login for the same user in the authentication source
  if (!denials.length) add({ id: 'retryAccepted', label: 'Later accepted login in the authentication log', state: 'na', note: 'No rejected login in this cluster.' });
  else {
    const d = denials[0];
    const later = authEv.flatMap((e) => e.events.filter((x) => x.claim === 'auth_granted' && x.actor === d.actor && x.ts > d.ts && x.ts - d.ts <= 600_000).map((x) => ({ e, x })));
    const lastTs = Math.max(0, ...authEv.flatMap((e) => e.events.map((x) => x.ts)));
    if (later.length) add({ id: 'retryAccepted', label: 'Later accepted login in the authentication log', state: 'observed', evidenceIds: [...new Set(later.map((l) => l.e.id))], eventIds: later.map((l) => l.x.id), note: `${d.actor ?? 'The user'} was accepted ${Math.round((later[0].x.ts - d.ts) / 1000)} s after the rejection.` });
    else if (authEv.length && lastTs - d.ts >= 120_000) add({ id: 'retryAccepted', label: 'Later accepted login in the authentication log', state: 'not_observed', evidenceIds: authEv.map((e) => e.id), note: `The authentication log runs ${Math.round((lastTs - d.ts) / 1000)} s past the rejection and shows no accepted login for ${d.actor ?? 'this user'}.` });
    else add({ id: 'retryAccepted', label: 'Later accepted login in the authentication log', state: 'unknown', collect: 'Authentication log covering at least 10 minutes after the rejection', note: 'The authentication log does not extend far enough past the rejection to rule a delayed record in or out.' });
  }

  // tsLag: records for the same attempt offset by more than 1 s
  const ac = has('auth-conflict');
  if (!ac) add({ id: 'tsLag', label: 'Conflicting records offset by more than 1 s', state: 'na', note: 'No authentication conflict in this cluster.' });
  else add({ id: 'tsLag', label: 'Conflicting records offset by more than 1 s', measured: true, state: ac.deltaMs > 1000 ? 'observed' : 'not_observed',
    evidenceIds: [ac.a.evidenceId, ac.b.evidenceId], eventIds: [ac.a.eventId, ac.b.eventId],
    note: `The two records are ${ac.deltaMs} ms apart, ${ac.deltaMs > 1000 ? 'enough for lag or skew to matter' : 'too close for ordinary logging delay or clock skew to explain'}.` });

  // dataAfterDeny
  if (!denials.length) add({ id: 'dataAfterDeny', label: 'Data activity after a rejected login', state: 'na', note: 'No rejected login in this cluster.' });
  else {
    const x = has('access-after-denial');
    add({ id: 'dataAfterDeny', label: 'Data activity after a rejected login', measured: true, state: x ? 'observed' : 'not_observed',
      evidenceIds: x ? [x.a.evidenceId, x.b.evidenceId] : [], eventIds: x ? [x.a.eventId, x.b.eventId] : [], note: x ? x.explanation : 'No data activity followed the rejection within 10 minutes.' });
  }

  // serviceAccountPath: a different (service) identity authenticated from the host that touched the data
  if (!acts.length) add({ id: 'serviceAccountPath', label: 'Another identity authenticated from the host that touched the data', state: 'na', note: 'No data activity in this cluster.' });
  else {
    const hits: { evId: string; eventId: string; name: string; ip: string }[] = [];
    for (const a of acts) {
      if (!a.ip) continue;
      for (const e of authEv) for (const x of e.events) {
        if (x.claim === 'auth_granted' && x.ip === a.ip && x.actor && x.actor !== a.actor && x.ts <= a.ts && a.ts - x.ts <= 300_000) hits.push({ evId: e.id, eventId: x.id, name: x.actor, ip: a.ip });
      }
    }
    add({ id: 'serviceAccountPath', label: 'Another identity authenticated from the host that touched the data', state: hits.length ? 'observed' : 'not_observed',
      evidenceIds: [...new Set(hits.map((h) => h.evId))], eventIds: hits.map((h) => h.eventId),
      note: hits.length ? `${hits[0].name} authenticated from ${hits[0].ip} shortly before the data activity, so the data layer may have been reached through that identity rather than the user's.` : 'No other identity authenticated from the host that touched the data.' });
  }

  // auditEntry
  if (!acts.length) add({ id: 'auditEntry', label: 'Audit-trail entry for the data activity', state: 'na', note: 'No data activity in this cluster.' });
  else {
    const gap = c.missing.filter((m) => m.real);
    if (!auditEv.length) add({ id: 'auditEntry', label: 'Audit-trail entry for the data activity', state: 'unknown', collect: 'Audit-trail log for the period', note: 'No audit-trail source was supplied, so the activity cannot be cross-checked.' });
    else if (gap.length) add({ id: 'auditEntry', label: 'Audit-trail entry for the data activity', measured: true, state: 'not_observed', evidenceIds: auditEv.map((e) => e.id), eventIds: gap.map((m) => m.id.replace('M-audit-', '')), note: gap[0].detail });
    else add({ id: 'auditEntry', label: 'Audit-trail entry for the data activity', state: 'observed', evidenceIds: auditEv.map((e) => e.id), note: 'An audit entry exists within 30 s of the data activity.' });
  }

  // integrity and sequence checks cover every file in the case, since a tampered audit trail matters even if it has no cluster records
  const bad = evidence.filter((e) => e.integrity === 'mismatch'), unref = evidence.filter((e) => e.integrity === 'recorded');
  if (bad.length) add({ id: 'integrityMismatch', label: 'Evidence file fails its reference hash', measured: true, state: 'observed', evidenceIds: bad.map((e) => e.id), note: `${names(bad.map((e) => e.id))} does not match its reference hash.` });
  else if (unref.length) add({ id: 'integrityMismatch', label: 'Evidence file fails its reference hash', state: 'unknown', evidenceIds: unref.map((e) => e.id), collect: `Reference hashes for ${names(unref.map((e) => e.id))}`, note: `${unref.length} file(s) have no reference hash, so tampering before ingestion cannot be excluded.` });
  else add({ id: 'integrityMismatch', label: 'Evidence file fails its reference hash', measured: true, state: 'not_observed', evidenceIds: evidence.map((e) => e.id), note: 'Every file in the case matches its reference hash. This does not exclude alteration before the reference was taken.' });

  // sequenceGap
  const seqEv = evidence.filter((e) => e.events.some((x) => x.seq !== undefined));
  const gapEv = evidence.filter((e) => e.anomalies.some((a) => a.startsWith('Sequence gap')));
  if (gapEv.length) add({ id: 'sequenceGap', label: 'Gap in a log sequence', measured: true, state: 'observed', evidenceIds: gapEv.map((e) => e.id), note: gapEv.flatMap((e) => e.anomalies.filter((a) => a.startsWith('Sequence gap'))).join('; ') });
  else if (seqEv.length) add({ id: 'sequenceGap', label: 'Gap in a log sequence', measured: true, state: 'not_observed', evidenceIds: seqEv.map((e) => e.id), note: 'Logs with sequence numbers are continuous.' });
  else add({ id: 'sequenceGap', label: 'Gap in a log sequence', state: 'na', note: 'None of the cluster sources carry sequence numbers.' });

  // logRotation
  const rot = evidence.flatMap((e) => e.events.filter((x) => x.claim === 'log_integrity_event').map((x) => ({ e, x })));
  add({ id: 'logRotation', label: 'Log rotated or cleared outside schedule', state: rot.length ? 'observed' : 'not_observed', evidenceIds: [...new Set(rot.map((r) => r.e.id))], eventIds: rot.map((r) => r.x.id), note: rot.length ? rot[0].x.message : 'No rotation or clearing event in the supplied logs.' });

  // netNoSession
  const nx = ['login-no-session', 'access-no-session', 'session-conflict'].map(has).filter(Boolean);
  if (nx.length || absents.length) add({ id: 'netNoSession', label: 'Network monitor saw no session', state: nx.length ? 'observed' : 'not_observed',
    evidenceIds: [...new Set(nx.flatMap((x) => [x!.a.evidenceId, x!.b.evidenceId]))], eventIds: nx.flatMap((x) => [x!.a.eventId, x!.b.eventId]), note: nx.length ? nx[0]!.explanation : 'The network monitor recorded no gap that covers the activity.' });
  else if (netEv.length) add({ id: 'netNoSession', label: 'Network monitor saw no session', state: 'not_observed', evidenceIds: netEv.map((e) => e.id), note: 'The network monitor shows no absence of session.' });
  else add({ id: 'netNoSession', label: 'Network monitor saw no session', state: 'unknown', collect: 'Network monitor or flow logs for the segment', note: 'No network source was supplied.' });

  // analyst-supplied findings (what-if toggles)
  const A = assumptions;
  if (netEv.length || absents.length) add({ id: 'sensorDrops', label: 'Network sensor reported capture drops', origin: 'analyst', state: A.netSensorDrops ? 'observed' : 'unknown', collect: 'Network sensor capture-drop statistics for the window', note: A.netSensorDrops ? 'Analyst-supplied finding: the sensor dropped packets in the window.' : 'No sensor statistics supplied.' });
  else add({ id: 'sensorDrops', label: 'Network sensor reported capture drops', origin: 'analyst', state: 'na', note: 'No network source.' });
  if (authEv.length) add({ id: 'authChainBroken', label: 'Authentication log hash chain is broken', origin: 'analyst', measured: !!A.authChainIntact, state: A.authChainBroken ? 'observed' : A.authChainIntact ? 'not_observed' : 'unknown', collect: 'Hash-chain or tamper-evident verification of the authentication server log', note: A.authChainBroken ? 'Analyst-supplied finding: the hash chain is broken.' : A.authChainIntact ? 'Analyst-supplied finding: the hash chain verified intact.' : 'No chain verification supplied.' });
  else add({ id: 'authChainBroken', label: 'Authentication log hash chain is broken', origin: 'analyst', state: 'na', note: 'No authentication source.' });
  if (grants.length) add({ id: 'appCacheFallback', label: 'Application can fall back to cached credentials', origin: 'analyst', state: A.appCacheFallback ? 'observed' : 'unknown', collect: 'Application auth-cache and fallback configuration', note: A.appCacheFallback ? 'Analyst-supplied finding: a local auth-cache fallback is enabled.' : 'Configuration not supplied.' });
  else add({ id: 'appCacheFallback', label: 'Application can fall back to cached credentials', origin: 'analyst', state: 'na', note: 'No application login in this cluster.' });
  if (acts.length) add({ id: 'svcKeyAnomalous', label: 'Service-account key used from an unexpected host', origin: 'analyst', state: A.svcKeyAnomalous ? 'observed' : 'unknown', collect: 'Service-account key usage history', note: A.svcKeyAnomalous ? 'Analyst-supplied finding: the key was used from an unexpected host.' : 'Key usage history not supplied.' });
  else add({ id: 'svcKeyAnomalous', label: 'Service-account key used from an unexpected host', origin: 'analyst', state: 'na', note: 'No data activity.' });

  // coverageGap
  const kinds = new Set(evidence.map((e) => e.sourceKind));
  const lack = CORE_KINDS.filter((k) => !kinds.has(k));
  add({ id: 'coverageGap', label: 'Core source types missing from the evidence', measured: true, state: lack.length ? 'observed' : 'not_observed', evidenceIds: [], note: lack.length ? `No ${lack.join(', ')} log has been supplied.` : 'Authentication, database, audit and network sources are all present.' });

  // externalRemote
  const rem = recs.filter((r) => r.claim === 'remote_session');
  if (!rem.length) add({ id: 'externalRemote', label: 'Remote session from an external address', state: 'na', note: 'No remote session in this cluster.' });
  else { const ext = rem.filter((r) => !isPrivate(r.ip)); add({ id: 'externalRemote', label: 'Remote session from an external address', state: ext.length ? 'observed' : 'not_observed', evidenceIds: [...new Set(ext.map((r) => r.evidenceId))], eventIds: ext.map((r) => r.eventId), note: ext.length ? `Remote session from ${ext[0].ip}, outside private ranges.` : 'Remote sessions came from internal addresses.' }); }
  return out;
}

/* ---------------------------------------------------------------- hypotheses */
interface Spec { probe: ProbeId; expect: 'present' | 'absent'; weight: number; text: string }
const META: Record<HId, { title: string; summary: string; kind: WIHypothesis['kind']; spec: Spec[]; alternatives: string[]; tests: string[] }> = {
  H1: {
    title: 'Legitimate activity with delayed authentication logging', kind: 'benign',
    summary: 'The activity was genuine. The authentication record that disagrees is late, misordered or belongs to a different attempt.',
    spec: [
      { probe: 'retryAccepted', expect: 'present', weight: 0.7, text: 'An accepted login for the same user appears once the delayed record is written' },
      { probe: 'tsLag', expect: 'present', weight: 0.5, text: 'The conflicting records are offset by lag or clock skew (more than 1 s)' },
      { probe: 'auditEntry', expect: 'present', weight: 0.4, text: 'The activity is audited like normal activity' },
      { probe: 'netNoSession', expect: 'absent', weight: 0.3, text: 'The network monitor sees the user session' },
      { probe: 'externalRemote', expect: 'absent', weight: 0.3, text: 'No unexplained external remote session' },
      { probe: 'integrityMismatch', expect: 'absent', weight: 0.3, text: 'Evidence files match their reference hashes' },
    ],
    alternatives: ['Clock skew between hosts', 'The rejection belongs to an earlier failed attempt and the success was never forwarded', 'Cached credentials let the application proceed (benign, but not a logging delay)'],
    tests: ['Compare NTP offsets for each host in the window', 'Re-order events using an independent timestamp such as SIEM ingest time'],
  },
  H2: {
    title: 'Authentication or audit record manipulation', kind: 'malicious',
    summary: 'A record was altered, inserted, deleted or suppressed in a logging source to hide or fabricate activity.',
    spec: [
      { probe: 'integrityMismatch', expect: 'present', weight: 0.5, text: 'A source file fails its reference hash' },
      { probe: 'authChainBroken', expect: 'present', weight: 0.8, text: 'The authentication log hash chain is broken' },
      { probe: 'sequenceGap', expect: 'present', weight: 0.6, text: 'A log sequence has a gap where entries were removed' },
      { probe: 'logRotation', expect: 'present', weight: 0.5, text: 'A log was rotated or cleared outside its schedule' },
      { probe: 'auditEntry', expect: 'absent', weight: 0.4, text: 'The audit entry for the activity is missing or suppressed' },
    ],
    alternatives: ['Routine log rotation or a pipeline fault produced the gap', 'Clock skew created a false conflict with no record altered', 'The file was altered after collection (a collection-chain problem, not a source problem)'],
    tests: ['Verify hash chains and sequence continuity', 'Compare with SIEM-forwarded copies of the same logs', 'Review privileged access to log hosts around the window'],
  },
  H3: {
    title: 'Unauthorized database or data-layer modification', kind: 'malicious',
    summary: 'Data was read or changed without a valid authentication decision, for example through an abused service account or forged session.',
    spec: [
      { probe: 'dataAfterDeny', expect: 'present', weight: 0.6, text: 'Data activity follows a rejected login' },
      { probe: 'serviceAccountPath', expect: 'present', weight: 0.4, text: 'Another identity authenticated from the host that touched the data' },
      { probe: 'svcKeyAnomalous', expect: 'present', weight: 0.7, text: 'A service-account key was used from an unexpected host' },
      { probe: 'externalRemote', expect: 'present', weight: 0.5, text: 'A remote session from an external address overlaps the activity' },
      { probe: 'auditEntry', expect: 'absent', weight: 0.5, text: 'The change left no audit-trail entry' },
      { probe: 'netNoSession', expect: 'present', weight: 0.3, text: 'The activity bypassed the monitored session path' },
      { probe: 'appCacheFallback', expect: 'absent', weight: 0.4, text: 'No benign cached-credential path exists that would explain access' },
    ],
    alternatives: ['A legitimate service account performs routine batch work against the data', 'Cached credentials in the application allowed access without an unauthorized actor', 'A mis-ordered log makes ordinary access look like access after denial'],
    tests: ['Inspect how the session token was issued and signed', 'Review service-account key use and source hosts', 'Search for the same pattern across other users and time windows'],
  },
  H4: {
    title: 'Incomplete evidence collection', kind: 'coverage',
    summary: 'The disagreement exists only because relevant logs, sensors or records were not collected, so what looks contradictory is partial.',
    spec: [
      { probe: 'coverageGap', expect: 'present', weight: 0.4, text: 'Core source types are missing from the evidence' },
      { probe: 'sensorDrops', expect: 'present', weight: 0.7, text: 'The network sensor dropped traffic in the window' },
      { probe: 'netNoSession', expect: 'present', weight: 0.4, text: 'A monitor reports no session where one should exist (blind spot)' },
    ],
    alternatives: ['The evidence is complete and the contradiction is real', 'Collection was complete but a source clock was wrong', 'A source was collected but not supplied to this investigation'],
    tests: ['Pull sensor packet-drop and capture statistics for the window', 'Confirm the application-to-database path crosses the monitored segment', 'Request the missing source types listed under Missing evidence'],
  },
};
export const HYP_ORDER: HId[] = ['H1', 'H2', 'H3', 'H4'];
export const HYP_TITLE: Record<HId, string> = { H1: META.H1.title, H2: META.H2.title, H3: META.H3.title, H4: META.H4.title };

function inferred(h: HId, c: Cluster): InferredStep[] {
  const first = (f: (r: Cluster['records'][number]) => boolean) => c.records.find(f);
  const grant = first((r) => r.claim === 'auth_granted'), denial = first((r) => r.claim === 'auth_denied');
  const act = first((r) => r.claim === 'data_access' || r.claim === 'data_change'), gap = first((r) => r.claim === 'session_absent');
  const at = (r: { ts: number } | undefined, d = 0) => (r ? r.ts + d : c.start + d);
  switch (h) {
    case 'H1': return [
      { ts: at(denial, 1), text: 'The authentication server writes a rejection that is late, misordered, or belongs to another attempt', basis: 'Inferred from the conflicting records' },
      { ts: at(grant, 500), text: 'The user completes a legitimate login whose accepted record reaches the log later or elsewhere', basis: 'Needed for the application success to be genuine' },
    ];
    case 'H2': return [
      { ts: at(act ?? denial, 1), text: 'A record is altered, inserted or removed in a logging source after the event', basis: 'Needed to explain the disagreement as manipulation' },
      { ts: c.end, text: 'The alteration should leave traces (hash, sequence or rotation) that integrity checks can find', basis: 'Expected side-effect, not yet observed unless listed as supporting' },
    ];
    case 'H3': return [
      { ts: at(grant, 1), text: 'A session is created without a valid authentication decision', basis: 'Application success despite a rejection' },
      { ts: at(act, -1), text: 'The data layer is reached through a service-account or forged-session path', basis: 'Needed to explain data activity after rejection' },
    ];
    default: return [
      { ts: at(gap, 1), text: 'A sensor or log pipeline misses part of the traffic', basis: 'Needed for the absence of a session to mean "not seen"' },
      { ts: c.end, text: 'Records that would settle the question exist outside the evidence collected', basis: 'Listed under Missing evidence' },
    ];
  }
}

export function reconstruct(evidence: EvidenceItem[], c: Cluster, assumptions: Assumptions = {}): WhatIf {
  const probes = computeProbes(evidence, c, assumptions);
  const P = new Map(probes.map((p) => [p.id, p]));
  const premise = c.contradictions[0]
    ? `${c.contradictions[0].a.sourceName} records “${c.contradictions[0].a.label}” while ${c.contradictions[0].b.sourceName} records “${c.contradictions[0].b.label}”.`
    : c.missing.find((m) => m.real)?.detail ?? 'No discrepancy was found among the compared sources.';
  const nothingToExplain = c.contradictions.length === 0 && !c.missing.some((m) => m.real);

  // expectation tables first, so "also explained by" can look across hypotheses
  const tables = {} as Record<HId, Expectation[]>;
  for (const id of HYP_ORDER) {
    tables[id] = META[id].spec.flatMap((s) => {
      const p = P.get(s.probe);
      if (!p || p.state === 'na') return [];
      let verdict: Verdict, contribution = 0;
      if (p.state === 'unknown') verdict = 'missing';
      else {
        const matches = (s.expect === 'present') === (p.state === 'observed');
        const factor = p.state === 'not_observed' && !p.measured ? 0.5 : 1;
        verdict = matches ? 'supports' : 'contradicts';
        contribution = (matches ? 1 : -1) * s.weight * factor;
      }
      return [{ ...s, state: p.state, verdict, contribution, note: p.note, evidenceIds: p.evidenceIds, eventIds: p.eventIds, collect: p.collect, alsoExplainedBy: [] as HId[] }];
    });
  }
  for (const id of HYP_ORDER) for (const e of tables[id]) {
    if (e.verdict !== 'supports') continue;
    e.alsoExplainedBy = HYP_ORDER.filter((o) => o !== id && tables[o].some((x) => x.probe === e.probe && x.expect === e.expect && x.verdict === 'supports'));
  }

  const logits = HYP_ORDER.map((id) => K * tables[id].reduce((s, e) => s + e.contribution, 0));
  const mx = Math.max(...logits), ex = logits.map((l) => Math.exp(l - mx)), sum = ex.reduce((a, b) => a + b, 0);
  const scores = ex.map((v) => (1 - FLOOR_MIX) * (v / sum) + FLOOR_MIX / HYP_ORDER.length);

  const hypotheses: WIHypothesis[] = HYP_ORDER.map((id, i) => {
    const t = tables[id], m = META[id];
    const total = t.reduce((s, e) => s + e.weight, 0), checked = t.filter((e) => e.verdict !== 'missing').reduce((s, e) => s + e.weight, 0);
    const mark = (rec: Record<string, Role>, key: string, v: 'supports' | 'contradicts') => { const cur = rec[key]; rec[key] = !cur || cur === 'neutral' ? v : cur === v ? v : 'mixed'; };
    const eventRoles: Record<string, Role> = {}, evidenceRoles: Record<string, Role> = {};
    for (const e of t) {
      if (e.verdict === 'missing') continue;
      e.eventIds.forEach((k) => mark(eventRoles, k, e.verdict as 'supports' | 'contradicts'));
      e.evidenceIds.forEach((k) => mark(evidenceRoles, k, e.verdict as 'supports' | 'contradicts'));
    }
    return {
      id, title: m.title, summary: m.summary, kind: m.kind, expectations: t,
      supporting: t.filter((e) => e.verdict === 'supports'), contradicting: t.filter((e) => e.verdict === 'contradicts'), missing: t.filter((e) => e.verdict === 'missing'),
      score: scores[i], coverage: total ? checked / total : 0,
      alternatives: m.alternatives, nextTests: [...new Set([...t.filter((e) => e.verdict === 'missing' && e.collect).map((e) => `Collect: ${e.collect}`), ...m.tests])],
      inferred: inferred(id, c), evidenceRoles, eventRoles,
    };
  });
  return { clusterId: c.id, subject: c.subject, premise, probes, hypotheses, nothingToExplain };
}

export const roleOfRecord = (h: WIHypothesis, eventId: string, evidenceId: string): Role => h.eventRoles[eventId] ?? h.evidenceRoles[evidenceId] ?? 'neutral';
export const leading = (w: WhatIf) => [...w.hypotheses].sort((a, b) => b.score - a.score)[0];
/** True when no hypothesis leads by at least `margin` over the runner-up. */
export const isUndecided = (w: WhatIf, margin = 0.12) => { const s = [...w.hypotheses].sort((a, b) => b.score - a.score); return s[0].score - s[1].score < margin; };
