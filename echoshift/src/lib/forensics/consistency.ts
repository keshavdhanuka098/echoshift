/**
 * Digital Reality Consistency Engine.
 * Compares what independent systems claim about the same activity. It reports contradictions, missing evidence and
 * ranked explanations with explicit uncertainty. By design it can NEVER emit "confirmed attack": the strongest
 * automatic verdict is 'suspicious' (requires analyst validation). Confirmation is a separate, human, gated action.
 */
import { BASE_RELIABILITY, CLAIM_SHORT, SOURCE_LABEL } from './sources';
import type { Assumptions, AssumptionKey, ClaimKind, EvidenceItem, LogEvent, Severity, SourceKind } from './types';

export interface Reliability { value: number; base: number; integrity: number; anomaly: number; notes: string[] }

export interface SourceRecord {
  key: string; evidenceId: string; kind: SourceKind; sourceName: string; claim: ClaimKind; label: string;
  ts: number; windowEnd?: number; eventId: string; excerpt: string; actor?: string; ip?: string; reliability: Reliability;
}
export interface Contradiction {
  id: string; rule: string; title: string; a: SourceRecord; b: SourceRecord; severity: Severity; deltaMs: number; explanation: string;
}
export interface Relation { id: string; rule: string; title: string; a: SourceRecord; b: SourceRecord; explanation: string }
export interface MissingItem { id: string; code: 'audit-entry' | 'audit-unavailable'; title: string; detail: string; ts: number; severity: Severity; real: boolean }
export interface PairCorr { a: string; b: string; score: number | null; agree: number; conflict: number }

export type HypId = 'clock' | 'gap' | 'stale' | 'bypass' | 'tamper';
export interface Hypothesis {
  id: HypId; title: string; summary: string; prob: number; malicious: boolean;
  supports: string[]; weakens: string[]; tests: string[]; explains: Record<string, 'explains' | 'strained' | 'conflicts'>;
}
export type VerdictLevel = 'consistent' | 'inconsistent' | 'suspicious';
export interface Verdict { level: VerdictLevel; headline: string; detail: string }

export interface Cluster {
  id: string; subject: string; start: number; end: number;
  records: SourceRecord[]; cards: SourceRecord[];
  contradictions: Contradiction[]; relations: Relation[]; missing: MissingItem[];
  matrix: PairCorr[]; score: number | null; sourceIds: string[];
  hypotheses: Hypothesis[]; observed: string[];
  uncertainty: number; completeness: number; halfWidth: number; corroboration: number; maliciousProb: number;
  affirming: SourceRecord[]; denying: SourceRecord[]; affirmWeight: number; denyWeight: number;
  verdict: Verdict;
}
export interface Analysis {
  clusters: Cluster[]; ignoredEvents: number; reliability: Record<string, Reliability>;
  globalIndicators: { integrityMismatch: boolean; sequenceGap: boolean; logRotation: boolean };
  ranAt: number;
}

/* ---------- reliability ---------- */
export function reliabilityOf(ev: EvidenceItem): Reliability {
  const base = BASE_RELIABILITY[ev.sourceKind];
  const integrity = ev.integrity === 'verified' ? 1 : ev.integrity === 'recorded' ? 0.93 : 0.35;
  const anomalyCount = ev.anomalies.filter((a) => !a.startsWith('Timezone')).length;
  const anomaly = Math.max(0.5, 1 - 0.12 * anomalyCount);
  const notes = [`Base reliability for ${SOURCE_LABEL[ev.sourceKind]}: ${(base * 100).toFixed(0)}%`];
  notes.push(ev.integrity === 'verified' ? 'Hash matches reference (×1.00)' : ev.integrity === 'recorded' ? 'Hash recorded, no reference supplied (×0.93)' : 'Hash does NOT match reference (×0.35)');
  if (anomalyCount) notes.push(`${anomalyCount} log anomal${anomalyCount > 1 ? 'ies' : 'y'} (×${anomaly.toFixed(2)})`);
  return { value: base * integrity * anomaly, base, integrity, anomaly, notes };
}

/* ---------- hypotheses ---------- */
const HYP_IDS: HypId[] = ['clock', 'gap', 'stale', 'bypass', 'tamper'];
const PRIOR: Record<HypId, number> = { clock: 0.15, gap: 0.25, stale: 0.25, bypass: 0.2, tamper: 0.15 };
const HYP_META: Record<HypId, { title: string; summary: string; malicious: boolean; tests: string[] }> = {
  clock: { title: 'Clock skew or timestamp misalignment', malicious: false,
    summary: 'System clocks disagree, so records that look contradictory may describe different moments.',
    tests: ['Compare NTP offsets for each host in the window', 'Re-order events using an independent timestamp (load balancer, SIEM ingest time)'] },
  gap: { title: 'Monitoring blind spot (sensor or pipeline gap)', malicious: false,
    summary: '"No session" may mean "not seen", not "did not happen": the sensor or log pipeline may have missed the traffic.',
    tests: ['Pull sensor packet-drop and capture statistics for the window', 'Confirm the app → database path crosses the monitored segment'] },
  stale: { title: 'Stale or cached authentication state / integration fault', malicious: false,
    summary: 'The application honoured a cached or locally issued credential while the authentication server rejected the live attempt.',
    tests: ['Review application auth-cache TTL and fallback configuration', 'Check whether the session token was minted by the authentication server'] },
  bypass: { title: 'Authentication bypass or forged session (possible intrusion)', malicious: true,
    summary: 'Access was granted without a valid authentication-server decision, by an abused service account, forged token or similar.',
    tests: ['Inspect how the session token was issued and signed', 'Review service-account key use and source hosts', 'Search for the same pattern across other users and time windows'] },
  tamper: { title: 'Log tampering or suppression in one or more sources', malicious: true,
    summary: 'One or more records were altered, deleted or suppressed to hide or fabricate activity.',
    tests: ['Verify hash chains and sequence continuity', 'Compare with SIEM-forwarded copies of the same logs', 'Review privileged access to log hosts around the window'] },
};

type LR = Record<HypId, number>;
interface Indicator { label: string; lr: LR; source: 'observed' | 'analyst' }
const L = (clock: number, gap: number, stale: number, bypass: number, tamper: number): LR => ({ clock, gap, stale, bypass, tamper });
export const INDICATORS: Record<string, Indicator> = {
  authConflict: { label: 'Application and authentication server disagree on the same attempt', lr: L(0.15, 0.1, 0.7, 0.6, 0.5), source: 'observed' },
  netAbsent: { label: 'Network monitor saw no session during the activity', lr: L(0.3, 0.8, 0.5, 0.5, 0.4), source: 'observed' },
  dataDespiteDeny: { label: 'Data was accessed after authentication was rejected', lr: L(0.2, 0.3, 0.5, 0.6, 0.3), source: 'observed' },
  tsAligned: { label: 'Conflicting records are within 1 s of each other (clocks agree)', lr: L(0.1, 0.9, 0.9, 0.9, 0.9), source: 'observed' },
  tsSkewed: { label: 'Conflicting records are >30 s apart', lr: L(0.85, 0.25, 0.25, 0.25, 0.25), source: 'observed' },
  physicalRemote: { label: 'User appears physically present and remotely connected', lr: L(0.2, 0.2, 0.3, 0.6, 0.3), source: 'observed' },
  auditMissing: { label: 'Expected audit-trail entry is absent', lr: L(0.2, 0.5, 0.3, 0.5, 0.8), source: 'observed' },
  integrityMismatch: { label: 'An evidence file does not match its reference hash', lr: L(0.2, 0.2, 0.2, 0.4, 0.9), source: 'observed' },
  sequenceGap: { label: 'A log has a gap in its sequence numbers', lr: L(0.2, 0.5, 0.2, 0.2, 0.85), source: 'observed' },
  logRotation: { label: 'A log was rotated or cleared outside its schedule', lr: L(0.2, 0.5, 0.2, 0.2, 0.8), source: 'observed' },
  netSensorDrops: { label: 'Network sensor reported capture drops in the window', lr: L(0.3, 0.9, 0.25, 0.25, 0.25), source: 'analyst' },
  authChainIntact: { label: 'Authentication server log hash chain verified intact', lr: L(1, 1, 1, 1, 0.1), source: 'analyst' },
  authChainBroken: { label: 'Authentication server log hash chain broken', lr: L(0.2, 0.3, 0.2, 0.5, 0.9), source: 'analyst' },
  appCacheFallback: { label: 'Application has local auth-cache fallback enabled', lr: L(0.25, 0.25, 0.9, 0.3, 0.25), source: 'analyst' },
  svcKeyAnomalous: { label: 'Service-account key used from an unexpected host', lr: L(0.2, 0.2, 0.2, 0.9, 0.4), source: 'analyst' },
};
export const ASSUMPTION_KEYS: AssumptionKey[] = ['netSensorDrops', 'authChainIntact', 'authChainBroken', 'appCacheFallback', 'svcKeyAnomalous'];
const MALICIOUS_CORROBORATION = 0.7; // an indicator corroborates manipulation only if it favours a malicious hypothesis...
const BENIGN_CEILING = 0.6; // ...without being about as likely under a benign one (so 'timestamps aligned' does not count)
const corroborates = (k: string) => {
  const lr = INDICATORS[k].lr;
  return Math.max(lr.bypass, lr.tamper) >= MALICIOUS_CORROBORATION && Math.max(lr.clock, lr.gap, lr.stale) < BENIGN_CEILING;
};

function score(observed: string[]) {
  const raw = {} as Record<HypId, number>;
  for (const h of HYP_IDS) raw[h] = observed.reduce((p, k) => p * INDICATORS[k].lr[h], PRIOR[h]);
  const sum = HYP_IDS.reduce((s, h) => s + raw[h], 0) || 1;
  const prob = {} as Record<HypId, number>;
  for (const h of HYP_IDS) prob[h] = raw[h] / sum;
  return prob;
}

/* ---------- clustering ---------- */
const WINDOW = 300_000;
const isPrivate = (ip?: string) => !!ip && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

class UF {
  p: number[];
  constructor(n: number) { this.p = Array.from({ length: n }, (_, i) => i); }
  f(x: number): number { return this.p[x] === x ? x : (this.p[x] = this.f(this.p[x])); }
  u(a: number, b: number) { this.p[this.f(a)] = this.f(b); }
}

const mkRecord = (e: LogEvent, ev: EvidenceItem, rel: Reliability): SourceRecord => ({
  key: e.id, evidenceId: ev.id, kind: ev.sourceKind, sourceName: ev.sourceName, claim: e.claim!, label: CLAIM_SHORT[e.claim!],
  ts: e.ts, windowEnd: e.windowEnd, eventId: e.id, excerpt: e.message, actor: e.actor, ip: e.ip, reliability: rel,
});
const covers = (r: SourceRecord, t: number) => (r.windowEnd !== undefined ? t >= r.ts && t <= r.windowEnd : Math.abs(t - r.ts) <= 60_000);
const sevW: Record<Severity, number> = { critical: 1, high: 1, medium: 0.75, low: 0.5 };

export function analyze(evidence: EvidenceItem[], assumptions: Assumptions = {}): Analysis {
  const reliability: Record<string, Reliability> = {};
  const evById = new Map<string, EvidenceItem>();
  evidence.forEach((e) => { reliability[e.id] = reliabilityOf(e); evById.set(e.id, e); });

  const all: SourceRecord[] = [];
  for (const ev of evidence) for (const e of ev.events) {
    if (!e.claim) continue;
    const r = mkRecord(e, ev, reliability[ev.id]);
    if (e.claim === 'log_integrity_event') continue;
    all.push(r);
  }
  const globalIndicators = {
    integrityMismatch: evidence.some((e) => e.integrity === 'mismatch'),
    sequenceGap: evidence.some((e) => e.anomalies.some((a) => a.startsWith('Sequence gap'))),
    logRotation: evidence.some((e) => e.events.some((x) => x.claim === 'log_integrity_event')),
  };
  all.sort((a, b) => a.ts - b.ts);

  // union claims that share an actor or session within WINDOW; then attach actor-less claims by IP.
  const uf = new UF(all.length);
  const last = new Map<string, number>();
  const linkKey = (k: string, i: number) => {
    const j = last.get(k);
    if (j !== undefined && all[i].ts - all[j].ts <= WINDOW) uf.u(i, j);
    last.set(k, i);
  };
  const ev = (r: SourceRecord) => evById.get(r.evidenceId)!.events.find((x) => x.id === r.eventId)!;
  const sess = all.map((r) => ev(r).session);
  all.forEach((r, i) => { if (r.actor) linkKey('u:' + r.actor, i); if (sess[i]) linkKey('s:' + sess[i], i); });
  const anchored = (i: number) => !!(all[i].actor || sess[i]);
  all.forEach((r, i) => {
    if (anchored(i)) return;
    if (r.ip) {
      let best = -1, bd = Infinity;
      all.forEach((o, j) => {
        if (j === i || !anchored(j) || o.ip !== r.ip) return;
        const d = Math.abs(o.ts - r.ts);
        if (d <= WINDOW && d < bd) { bd = d; best = j; }
      });
      if (best >= 0) { uf.u(i, best); return; }
      linkKey('i:' + r.ip, i);
    }
  });

  const groups = new Map<number, number[]>();
  all.forEach((_, i) => { const g = uf.f(i); (groups.get(g) ?? groups.set(g, []).get(g)!).push(i); });

  const clusters: Cluster[] = [];
  let ignored = 0;
  const auditEvents = evidence.flatMap((e) => (e.sourceKind === 'audit' ? e.events.filter((x) => x.claim === 'audit_entry') : []));
  const hasAuditEvidence = evidence.some((e) => e.sourceKind === 'audit');

  for (const idxs of groups.values()) {
    const records = idxs.map((i) => all[i]);
    const srcIds = [...new Set(records.map((r) => r.evidenceId))];
    if (srcIds.length < 2) { ignored += records.length; continue; }

    const contradictions = new Map<string, Contradiction>();
    const relations = new Map<string, Relation>();
    const addC = (rule: string, title: string, a: SourceRecord, b: SourceRecord, severity: Severity, explanation: string) => {
      const k = `${a.evidenceId}|${b.evidenceId}|${rule}`;
      const d = Math.abs(a.ts - b.ts);
      const prev = contradictions.get(k);
      if (!prev || d < prev.deltaMs) contradictions.set(k, { id: `X-${rule}-${a.eventId}-${b.eventId}`, rule, title, a, b, severity, deltaMs: d, explanation });
    };
    const addR = (rule: string, title: string, a: SourceRecord, b: SourceRecord, explanation: string) => {
      const k = `${a.evidenceId}|${b.evidenceId}|${rule}`;
      if (!relations.has(k)) relations.set(k, { id: `S-${rule}-${a.eventId}-${b.eventId}`, rule, title, a, b, explanation });
    };

    for (const a of records) for (const b of records) {
      if (a.evidenceId === b.evidenceId) continue;
      const sameActor = !a.actor || !b.actor || a.actor === b.actor;
      if (a.claim === 'auth_granted' && b.claim === 'auth_denied' && Math.abs(a.ts - b.ts) <= 5000)
        addC('auth-conflict', 'Authentication outcome disagrees', a, b, 'high',
          `${a.sourceName} recorded success but ${b.sourceName} recorded a rejection for the same attempt, ${Math.abs(a.ts - b.ts)} ms apart. Two systems that should agree on one decision do not.`);
      if (a.claim === 'auth_granted' && b.claim === 'session_absent' && covers(b, a.ts))
        addC('login-no-session', 'Login reported, but no session observed', a, b, 'medium',
          `${a.sourceName} reports a successful login while ${b.sourceName} observed no session covering that moment. Absence of observation is weaker evidence than a positive record.`);
      if ((a.claim === 'data_access' || a.claim === 'data_change') && b.claim === 'auth_denied' && sameActor && a.ts > b.ts && a.ts - b.ts <= 600_000)
        addC('access-after-denial', 'Data accessed after authentication was rejected', a, b, 'high',
          `${a.sourceName} shows data activity ${Math.round((a.ts - b.ts) / 1000)} s after ${b.sourceName} rejected the user. This is only possible if another authorisation path existed (e.g. a service account) or a record is wrong.`);
      if ((a.claim === 'data_access' || a.claim === 'data_change') && b.claim === 'session_absent' && covers(b, a.ts))
        addC('access-no-session', 'Data activity with no observed session', a, b, 'medium',
          `${a.sourceName} shows data activity inside a window where ${b.sourceName} saw no session to the application.`);
      if (a.claim === 'session_present' && b.claim === 'session_absent' && covers(b, a.ts))
        addC('session-conflict', 'Session presence disagrees', a, b, 'medium', `${a.sourceName} reports an active session while ${b.sourceName} reports none.`);
      if (a.claim === 'physical_entry' && b.claim === 'remote_session' && sameActor && Math.abs(a.ts - b.ts) <= 3_600_000) {
        const ext = !isPrivate(b.ip);
        addC('physical-remote', 'Physical and remote presence overlap', a, b, ext ? 'medium' : 'low',
          `The same user badged in physically and holds a remote session${ext ? ' from an external address' : ''} within ${Math.round(Math.abs(a.ts - b.ts) / 60000)} min. This can be legitimate (credential sharing, VPN from inside) but needs explaining.`);
      }
      // agreement
      if (a.claim === 'auth_granted' && (b.claim === 'data_access' || b.claim === 'data_change') && sameActor && b.ts > a.ts && b.ts - a.ts <= 600_000)
        addR('grant-then-access', 'Login precedes data access', a, b, `${a.sourceName} login success precedes ${b.sourceName} data activity: a consistent causal chain.`);
      if (a.claim === 'auth_denied' && b.claim === 'session_absent' && covers(b, a.ts))
        addR('denial-no-session', 'Rejection and absent session agree', a, b, `${a.sourceName} rejected the login and ${b.sourceName} independently saw no session. Two sources agree no valid session existed.`);
      if ((a.claim === 'data_change' || a.claim === 'data_access') && b.claim === 'audit_entry' && Math.abs(a.ts - b.ts) <= 30_000)
        addR('audited', 'Activity is audited', a, b, `${b.sourceName} wrote an audit entry within 30 s of the activity.`);
      if (a.claim === 'auth_granted' && b.claim === 'session_present' && Math.abs(a.ts - b.ts) <= 60_000)
        addR('grant-session', 'Login and session agree', a, b, 'Login success and an active session were both recorded.');
    }

    // missing evidence
    const missing: MissingItem[] = [];
    const acts = records.filter((r) => r.claim === 'data_access' || r.claim === 'data_change');
    if (acts.length) {
      if (!hasAuditEvidence) {
        const f = acts[0];
        missing.push({ id: `M-audit-unavail-${f.eventId}`, code: 'audit-unavailable', title: 'No audit-trail evidence supplied', real: false, ts: f.ts, severity: 'medium',
          detail: 'The investigation contains no audit-trail source, so data activity cannot be cross-checked. This is a coverage gap, not proof that nothing was written.' });
      } else {
        for (const a of acts) {
          if (!auditEvents.some((x) => Math.abs(x.ts - a.ts) <= 30_000))
            missing.push({ id: `M-audit-${a.eventId}`, code: 'audit-entry', title: 'No audit entry for data activity', real: true, ts: a.ts, severity: 'high',
              detail: `${a.sourceName} shows "${a.excerpt}" but no audit-trail entry exists within 30 s of it, although audit entries exist before and after.` });
        }
      }
    }

    const cons = [...contradictions.values()].sort((x, y) => (y.severity === 'high' ? 1 : 0) - (x.severity === 'high' ? 1 : 0) || x.a.ts - y.a.ts);
    const rels = [...relations.values()];

    // scores
    const w = (a: SourceRecord, b: SourceRecord) => a.reliability.value * b.reliability.value;
    const agreeW = rels.reduce((s, r) => s + w(r.a, r.b), 0);
    const confW = cons.reduce((s, c) => s + w(c.a, c.b) * sevW[c.severity], 0);
    const scoreVal = agreeW + confW > 0 ? Math.round((agreeW / (agreeW + confW)) * 100) : null;

    const matrix: PairCorr[] = [];
    for (let i = 0; i < srcIds.length; i++) for (let j = i + 1; j < srcIds.length; j++) {
      const A = srcIds[i], B = srcIds[j];
      const inPair = (x: { a: SourceRecord; b: SourceRecord }) => (x.a.evidenceId === A && x.b.evidenceId === B) || (x.a.evidenceId === B && x.b.evidenceId === A);
      const ag = rels.filter(inPair).reduce((s, r) => s + w(r.a, r.b), 0);
      const cf = cons.filter(inPair).reduce((s, c) => s + w(c.a, c.b) * sevW[c.severity], 0);
      matrix.push({ a: A, b: B, agree: ag, conflict: cf, score: ag + cf > 0 ? (ag - cf) / (ag + cf) : null });
    }

    // cards: one record per source, most relevant first (in a contradiction, else earliest)
    const inCon = new Set(cons.flatMap((c) => [c.a.key, c.b.key]));
    const firstAff = Math.min(...records.filter((r) => r.claim !== 'session_absent' && r.claim !== 'auth_denied').map((r) => r.ts), Infinity);
    const cards = srcIds.map((id) => {
      const rs = records.filter((r) => r.evidenceId === id);
      const ranked = [...rs].sort((x, y) => {
        const cx = inCon.has(x.key) ? 0 : 1, cy = inCon.has(y.key) ? 0 : 1;
        if (cx !== cy) return cx - cy;
        const ex = x.windowEnd !== undefined && covers(x, firstAff) ? 0 : 1, ey = y.windowEnd !== undefined && covers(y, firstAff) ? 0 : 1;
        return ex - ey || x.ts - y.ts;
      });
      return ranked[0];
    }).sort((a, b) => a.ts - b.ts);

    // hypotheses
    const observed: string[] = [];
    const has = (r: string) => cons.some((c) => c.rule === r);
    if (has('auth-conflict')) observed.push('authConflict');
    if (has('login-no-session') || has('access-no-session') || has('session-conflict')) observed.push('netAbsent');
    if (has('access-after-denial')) observed.push('dataDespiteDeny');
    const ac = cons.find((c) => c.rule === 'auth-conflict');
    if (ac) observed.push(ac.deltaMs < 1000 ? 'tsAligned' : ac.deltaMs > 30_000 ? 'tsSkewed' : '');
    if (has('physical-remote')) observed.push('physicalRemote');
    if (missing.some((m) => m.real)) observed.push('auditMissing');
    if (globalIndicators.integrityMismatch) observed.push('integrityMismatch');
    if (globalIndicators.sequenceGap) observed.push('sequenceGap');
    if (globalIndicators.logRotation) observed.push('logRotation');
    ASSUMPTION_KEYS.forEach((k) => { if (assumptions[k]) observed.push(k); });
    const obs = observed.filter(Boolean);

    const discrepancies = cons.length + missing.filter((m) => m.real).length;
    const prob = score(obs);
    const probs = HYP_IDS.map((h) => prob[h]);
    const entropy = -probs.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0) / Math.log(HYP_IDS.length);
    const verifiedShare = srcIds.filter((id) => evById.get(id)!.integrity === 'verified').length / srcIds.length;
    const kinds = new Set(srcIds.map((id) => evById.get(id)!.sourceKind));
    const completeness = Math.min(1, Math.min(kinds.size, 4) / 4 * 0.5 + verifiedShare * 0.25 + (hasAuditEvidence ? 0.25 : 0));
    const halfWidth = 0.05 + 0.3 * (1 - completeness);
    const corroboration = obs.filter(corroborates).length;
    const maliciousProb = prob.bypass + prob.tamper;

    const explain = (h: HypId): Hypothesis['explains'] => {
      const o: Hypothesis['explains'] = {};
      for (const r of records) {
        const ind = r.claim === 'auth_granted' || r.claim === 'auth_denied' ? (has('auth-conflict') ? 'authConflict' : '')
          : r.claim === 'session_absent' ? 'netAbsent' : r.claim === 'data_access' || r.claim === 'data_change' ? (has('access-after-denial') ? 'dataDespiteDeny' : '') : '';
        if (!ind) continue;
        const lr = INDICATORS[ind].lr[h];
        o[r.key] = lr >= 0.5 ? 'explains' : lr >= 0.3 ? 'strained' : 'conflicts';
      }
      return o;
    };
    const hypotheses: Hypothesis[] = HYP_IDS.map((h) => ({
      id: h, title: HYP_META[h].title, summary: HYP_META[h].summary, malicious: HYP_META[h].malicious, prob: prob[h], tests: HYP_META[h].tests,
      supports: obs.filter((k) => INDICATORS[k].lr[h] >= 0.6).map((k) => INDICATORS[k].label),
      weakens: obs.filter((k) => INDICATORS[k].lr[h] <= 0.3).map((k) => INDICATORS[k].label),
      explains: explain(h),
    })).sort((a, b) => b.prob - a.prob);

    let verdict: Verdict;
    if (discrepancies === 0) verdict = { level: 'consistent', headline: 'Sources are consistent', detail: 'No contradictions or missing expected evidence were found among the sources compared. This does not prove the records are authentic, only that they agree.' };
    else if (maliciousProb >= 0.6 && corroboration >= 2) verdict = {
      level: 'suspicious', headline: 'Elevated suspicion: analyst validation required',
      detail: `Multiple independent indicators (${corroboration}) point toward manipulation, but this is an automated assessment. It is not a confirmed attack. Validate against the tests listed before concluding.` };
    else verdict = {
      level: 'inconsistent', headline: 'Inconsistency detected: cause undetermined',
      detail: `Sources disagree, but ${corroboration === 0 ? 'no independent indicator of manipulation was found' : 'only one independent indicator of manipulation was found'}. An inconsistency on its own is not evidence of an attack; benign explanations remain plausible.` };

    const affirming = records.filter((r) => r.claim !== 'session_absent' && r.claim !== 'auth_denied' && r.claim !== 'audit_entry');
    const denying = [...records.filter((r) => r.claim === 'session_absent' || r.claim === 'auth_denied')];
    // dedupe denial windows that don't cover any activity
    const firstA = affirming.length ? Math.min(...affirming.map((r) => r.ts)) : 0;
    const denyUsed = denying.filter((r) => r.claim !== 'session_absent' || affirming.some((a) => covers(r, a.ts)) || covers(r, firstA));
    const sumW = (rs: SourceRecord[]) => rs.reduce((s, r) => s + r.reliability.value, 0);

    const subjectRec = records.find((r) => r.actor) ?? records[0];
    clusters.push({
      id: `C-${records[0].eventId}`, subject: subjectRec.actor ?? subjectRec.ip ?? 'unknown subject',
      start: Math.min(...records.map((r) => r.ts)), end: Math.max(...records.map((r) => r.windowEnd ?? r.ts)),
      records, cards, contradictions: cons, relations: rels, missing, matrix, score: scoreVal, sourceIds: srcIds,
      hypotheses, observed: obs, uncertainty: entropy, completeness, halfWidth, corroboration, maliciousProb,
      affirming, denying: denyUsed, affirmWeight: sumW(affirming), denyWeight: sumW(denyUsed), verdict,
    });
  }

  clusters.sort((a, b) => {
    const rank = (c: Cluster) => (c.verdict.level === 'suspicious' ? 2 : c.verdict.level === 'inconsistent' ? 1 : 0);
    return rank(b) - rank(a) || b.contradictions.length - a.contradictions.length || a.start - b.start;
  });
  return { clusters, ignoredEvents: ignored, reliability, globalIndicators, ranAt: Date.now() };
}

export const VERDICT_STYLE: Record<VerdictLevel, string> = {
  consistent: 'emerald', inconsistent: 'amber', suspicious: 'rose',
};
