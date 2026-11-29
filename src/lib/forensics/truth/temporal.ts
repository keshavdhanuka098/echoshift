/**
 * Temporal truth reconstruction.
 *
 * Merges every event from every evidence file onto one UTC axis while keeping the ORIGINAL timestamp text beside the
 * normalised value. Every event carries an uncertainty interval:
 *
 *     half-width = timestamp resolution / 2  +  NOMINAL_CLOCK_TOLERANCE_MS
 *
 * The nominal tolerance is an ASSUMPTION (hosts are NTP-synchronised to about a second), not a measurement, and the UI says
 * so. Where cross-source causal pairs let us measure an offset, that measurement is reported separately.
 *
 * Ordering is only called "established" when two records are further apart than their combined uncertainty. Anything closer
 * is reported as "not established by timestamps" instead of pretending the recorded order is the real order.
 */
import type { Analysis } from '../consistency';
import type { EvidenceItem, LogEvent } from '../types';
import { fmtDelta } from '../format';

const last = <T,>(a: T[]): T => a[a.length - 1];

export const NOMINAL_CLOCK_TOLERANCE_MS = 1000;
export const MAX_TEMPORAL_EVENTS = 3000;

export type TimeBasis = 'epoch' | 'utc-explicit' | 'offset-explicit' | 'assumed-utc' | 'syslog';
export const BASIS_LABEL: Record<TimeBasis, string> = {
  epoch: 'Unix epoch (UTC by definition)', 'utc-explicit': 'ISO 8601, explicit Z', 'offset-explicit': 'ISO 8601, explicit offset',
  'assumed-utc': 'No timezone stated; interpreted as UTC', syslog: 'Syslog style; no year or timezone; interpreted as UTC',
};

export type IssueKind =
  | 'out-of-order' | 'sequence-time' | 'causal-violation' | 'order-indeterminate' | 'clock-offset' | 'clock-drift' | 'timezone'
  | 'duplicate' | 'time-gap' | 'sequence-gap' | 'rotation' | 'contradiction' | 'post-session';
export const ISSUE_LABEL: Record<IssueKind, string> = {
  'out-of-order': 'Out of order', 'sequence-time': 'Sequence vs time', 'causal-violation': 'Causality violated', 'order-indeterminate': 'Order not established',
  'clock-offset': 'Clock offset', 'clock-drift': 'Clock drift', timezone: 'Timezone', duplicate: 'Duplicate', 'time-gap': 'Time gap',
  'sequence-gap': 'Sequence gap', rotation: 'Log rotated', contradiction: 'Contradiction', 'post-session': 'Activity after session end',
};
export type IssueSeverity = 'high' | 'medium' | 'low';

export interface TIssue {
  id: string; kind: IssueKind; severity: IssueSeverity; title: string; detail: string;
  basis: 'observed' | 'inferred';
  eventIds: string[]; evidenceIds: string[]; start: number; end: number;
  /** For gaps: events from OTHER evidence files that fall inside the gap window. */
  coveredEventIds?: string[];
  impliedOffsetMs?: number;
}

export interface TEvent {
  id: string; evidenceId: string; evidenceName: string; line: number;
  /** The timestamp text exactly as it appears in the evidence file. */
  tsRaw: string;
  basis: TimeBasis; offsetLabel?: string;
  /** Normalised instant, epoch ms UTC. */
  normalized: number; windowEnd?: number;
  resolutionMs: number; halfWidthMs: number; lo: number; hi: number;
  message: string; claim?: LogEvent['claim']; actor?: string; seq?: number; raw: string;
  issueIds: string[];
}

export interface OffsetEstimate { vsId: string; vsName: string; n: number; medianMs: number; minMs: number; maxMs: number; rule: string }
export interface SourceClock {
  evidenceId: string; name: string; events: number; first: number; last: number;
  basis: Partial<Record<TimeBasis, number>>; toleranceMs: number;
  /** Signed offsets measured against other sources: effect timestamp minus cause timestamp. */
  offsets: OffsetEstimate[];
}
export interface TemporalModel {
  events: TEvent[]; issues: TIssue[]; sources: SourceClock[];
  span: { start: number; end: number } | null; truncated: boolean;
  /** Pairs of records that should be causally ordered, with the verdict on whether timestamps establish that order. */
  pairs: CausalPair[];
  notes: string[];
}
export interface CausalPair {
  rule: string; causeId: string; effectId: string; deltaMs: number; uncertaintyMs: number;
  order: 'established' | 'not-established' | 'violated';
}

/* ------------------------------ timestamp basis ------------------------------ */
export function classifyTimestamp(raw: string): { basis: TimeBasis; offsetLabel?: string; resolutionMs: number } {
  const t = raw.trim();
  if (/^\d{13}$/.test(t)) return { basis: 'epoch', resolutionMs: 1 };
  if (/^\d{10}(\.\d+)?$/.test(t)) { const f = t.split('.')[1]; return { basis: 'epoch', resolutionMs: f ? Math.max(1, 1000 / 10 ** f.length) : 1000 }; }
  const frac = /\d{2}:\d{2}:\d{2}[.,](\d+)/.exec(t)?.[1];
  const resolutionMs = frac ? Math.max(1, 1000 / 10 ** frac.length) : 1000;
  if (/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i.test(t)) return { basis: 'syslog', resolutionMs: 1000 };
  if (/Z$/.test(t)) return { basis: 'utc-explicit', offsetLabel: 'Z', resolutionMs };
  const off = /([+-]\d{2}:?\d{2})$/.exec(t)?.[1];
  if (off) return { basis: 'offset-explicit', offsetLabel: off.includes(':') ? off : `${off.slice(0, 3)}:${off.slice(3)}`, resolutionMs };
  return { basis: 'assumed-utc', resolutionMs };
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 19);

/* ------------------------------ main ------------------------------ */
export function buildTemporal(evidence: EvidenceItem[], analysis: Analysis): TemporalModel {
  const issues: TIssue[] = [];
  const byId = new Map<string, TEvent>();
  const evName = new Map(evidence.map((e) => [e.id, e.name]));
  const evKind = new Map(evidence.map((e) => [e.id, e.sourceKind]));
  const perFile = new Map<string, TEvent[]>();
  const addIssue = (i: Omit<TIssue, 'id'>) => { const id = `T-${i.kind}-${issues.length + 1}`; issues.push({ ...i, id }); i.eventIds.forEach((e) => byId.get(e)?.issueIds.push(id)); return id; };

  // 1. normalise every event ------------------------------------------------------------------------------------------
  for (const ev of evidence) {
    const list: TEvent[] = [];
    for (const e of ev.events) {
      const c = classifyTimestamp(e.tsRaw);
      const hw = c.resolutionMs / 2 + NOMINAL_CLOCK_TOLERANCE_MS;
      const t: TEvent = {
        id: e.id, evidenceId: ev.id, evidenceName: ev.name, line: e.line, tsRaw: e.tsRaw, basis: c.basis, offsetLabel: c.offsetLabel,
        normalized: e.ts, windowEnd: e.windowEnd, resolutionMs: c.resolutionMs, halfWidthMs: hw, lo: e.ts - hw, hi: (e.windowEnd ?? e.ts) + hw,
        message: e.message, claim: e.claim, actor: e.actor, seq: e.seq, raw: e.raw, issueIds: [],
      };
      list.push(t); byId.set(t.id, t);
    }
    perFile.set(ev.id, list);
  }
  const allEvents = [...perFile.values()].flat();

  // 2. per-file: out-of-order, sequence vs time, duplicates, sequence gaps, rotation, time gaps ------------------------
  for (const ev of evidence) {
    const list = perFile.get(ev.id)!;
    let maxTs = -Infinity, maxEv: TEvent | null = null, ooo = 0;
    for (const t of list) {
      if (maxEv && t.normalized < maxTs - 2 * t.halfWidthMs) {
        if (ooo++ < 10) addIssue({
          kind: 'out-of-order', severity: 'medium', basis: 'observed', title: `Line ${t.line} is earlier than line ${maxEv.line}`,
          detail: `${ev.name}: line ${t.line} (${t.tsRaw}) is ${fmtDelta(maxTs - t.normalized)} earlier than line ${maxEv.line} (${maxEv.tsRaw}) although it was written later. Causes include a clock step, buffered or merged writers, or reordered / edited lines.`,
          eventIds: [maxEv.id, t.id], evidenceIds: [ev.id], start: t.normalized, end: maxTs,
        });
      }
      if (t.normalized > maxTs) { maxTs = t.normalized; maxEv = t; }
    }
    if (ooo > 10) addIssue({ kind: 'out-of-order', severity: 'medium', basis: 'observed', title: `${ooo - 10} more out-of-order lines in ${ev.name}`, detail: 'Only the first 10 are listed individually.', eventIds: [], evidenceIds: [ev.id], start: list[0]?.normalized ?? 0, end: maxTs });

    const seqd = list.filter((t) => t.seq !== undefined);
    const seenSeq = new Map<number, TEvent>();
    for (let i = 0; i < seqd.length; i++) {
      const t = seqd[i], prev = seqd[i - 1];
      const dup = seenSeq.get(t.seq!);
      if (dup) addIssue({ kind: 'duplicate', severity: 'medium', basis: 'observed', title: `Sequence number ${t.seq} appears twice`, detail: `${ev.name} lines ${dup.line} and ${t.line} carry the same sequence number. Sequence numbers are meant to be unique, so one record may be replayed, duplicated or rewritten.`, eventIds: [dup.id, t.id], evidenceIds: [ev.id], start: dup.normalized, end: t.normalized });
      else seenSeq.set(t.seq!, t);
      if (!prev) continue;
      if (t.seq! > prev.seq! + 1) {
        const missing = t.seq! - prev.seq! - 1;
        const covered = allEvents.filter((o) => o.evidenceId !== ev.id && o.normalized >= prev.normalized && o.normalized <= t.normalized).map((o) => o.id);
        addIssue({
          kind: 'sequence-gap', severity: 'high', basis: 'observed', title: `${missing} entr${missing === 1 ? 'y' : 'ies'} missing (seq ${prev.seq} → ${t.seq})`,
          detail: `${ev.name}: sequence numbers jump between ${clock(prev.normalized)} and ${clock(t.normalized)} UTC, so ${missing} record${missing === 1 ? ' was' : 's were'} deleted, never written, or stored elsewhere.${covered.length ? ` ${covered.length} event${covered.length === 1 ? '' : 's'} from other sources fall inside this window and cannot be cross-checked against this file.` : ''}`,
          eventIds: [prev.id, t.id], evidenceIds: [ev.id], start: prev.normalized, end: t.normalized, coveredEventIds: covered,
        });
      }
      if (t.seq! > prev.seq! && t.normalized < prev.normalized - 2 * t.halfWidthMs) addIssue({
        kind: 'sequence-time', severity: 'high', basis: 'observed', title: 'Sequence numbers rise while timestamps fall',
        detail: `${ev.name}: seq ${prev.seq} → ${t.seq} increases but the timestamp moves back ${fmtDelta(prev.normalized - t.normalized)}. Sequence and time cannot both be right; one of them was altered or the clock stepped.`,
        eventIds: [prev.id, t.id], evidenceIds: [ev.id], start: t.normalized, end: prev.normalized,
      });
    }

    const lastRaw = new Map<string, TEvent>(), lastFp = new Map<string, TEvent>();
    for (const t of list) {
      const rawKey = t.raw.trim();
      const src = ev.events.find((e) => e.id === t.id)!;
      const fp = [src.claim ?? src.message, src.actor, src.ip, src.record, src.session, src.host].join('|');
      const exact = lastRaw.get(rawKey);
      if (exact) addIssue({ kind: 'duplicate', severity: 'low', basis: 'observed', title: `Line ${t.line} duplicates line ${exact.line}`, detail: `${ev.name}: the two lines are byte-identical. A repeated write, a replayed log shipper, or a pasted line.`, eventIds: [exact.id, t.id], evidenceIds: [ev.id], start: exact.normalized, end: t.normalized });
      else {
        const near = lastFp.get(fp);
        if (near && src.message && Math.abs(t.normalized - near.normalized) <= 5000 && !t.seq)
          addIssue({ kind: 'duplicate', severity: 'low', basis: 'observed', title: `Near-duplicate event on lines ${near.line} and ${t.line}`, detail: `${ev.name}: the same event (same actor, address, record and text) appears twice within ${fmtDelta(Math.abs(t.normalized - near.normalized))}.`, eventIds: [near.id, t.id], evidenceIds: [ev.id], start: near.normalized, end: t.normalized });
      }
      lastRaw.set(rawKey, t); lastFp.set(fp, t);
      if (t.claim === 'log_integrity_event') addIssue({ kind: 'rotation', severity: 'high', basis: 'observed', title: 'Log rotated or cleared', detail: `${ev.name} line ${t.line}: "${t.message}". Records written after this point may have been removed from this file.`, eventIds: [t.id], evidenceIds: [ev.id], start: t.normalized, end: t.normalized });
    }

    if (list.length >= 8) {
      const times = list.map((t) => t.normalized).sort((a, b) => a - b), gaps = times.slice(1).map((x, i) => x - times[i]);
      const thr = Math.max(300_000, 5 * median(gaps.filter((g) => g > 0).length ? gaps.filter((g) => g > 0) : [1]));
      gaps.forEach((g, i) => {
        if (g <= thr) return;
        const a = times[i], b = times[i + 1];
        const covered = allEvents.filter((o) => o.evidenceId !== ev.id && o.normalized > a && o.normalized < b).map((o) => o.id);
        addIssue({ kind: 'time-gap', severity: 'medium', basis: 'observed', title: `${fmtDelta(g)} with no records`, detail: `${ev.name} has no entries between ${clock(a)} and ${clock(b)} UTC, more than 5× its typical spacing. It may have been quiet, or not collecting.${covered.length ? ` ${covered.length} event${covered.length === 1 ? '' : 's'} from other sources occurred in this window.` : ''}`, eventIds: [], evidenceIds: [ev.id], start: a, end: b, coveredEventIds: covered });
      });
    }
  }

  // 3. timezone representation ---------------------------------------------------------------------------------------
  const labels = new Map<string, Set<string>>();
  for (const [id, list] of perFile) labels.set(id, new Set(list.map((t) => t.offsetLabel ?? (t.basis === 'epoch' ? 'epoch' : 'none'))));
  for (const [id, set] of labels) {
    if (set.size > 1 && [...set].filter((x) => x !== 'epoch').length > 1) addIssue({ kind: 'timezone', severity: 'medium', basis: 'observed', title: 'Mixed timezone notations in one file', detail: `${evName.get(id)} mixes timestamp notations (${[...set].join(', ')}). Entries without a stated zone were read as UTC and may be local time.`, eventIds: [], evidenceIds: [id], start: perFile.get(id)![0]?.normalized ?? 0, end: (perFile.get(id)!.length ? last(perFile.get(id)!).normalized : 0) });
  }
  const assumed = evidence.filter((e) => perFile.get(e.id)!.some((t) => t.basis === 'assumed-utc' || t.basis === 'syslog'));
  const nonUtc = new Set<string>();
  for (const list of perFile.values()) for (const t of list) if (t.offsetLabel && t.offsetLabel !== 'Z' && !/^[+-]00:?00$/.test(t.offsetLabel)) nonUtc.add(t.offsetLabel);
  for (const ev of assumed) {
    const n = perFile.get(ev.id)!.filter((t) => t.basis === 'assumed-utc' || t.basis === 'syslog').length;
    addIssue({
      kind: 'timezone', severity: nonUtc.size ? 'medium' : 'low', basis: 'inferred', title: `${ev.name}: no timezone on ${n} timestamp${n === 1 ? '' : 's'}`,
      detail: `Read as UTC by assumption.${nonUtc.size ? ` Other evidence uses explicit offsets (${[...nonUtc].join(', ')}), so this file may be in local time and shifted by that amount.` : ' If the system logs local time, every event from this file is shifted by its UTC offset.'}`,
      eventIds: [], evidenceIds: [ev.id], start: perFile.get(ev.id)![0].normalized, end: last(perFile.get(ev.id)!).normalized,
    });
  }

  // 4. cross-source causal pairs -> order, offset, drift, timezone ---------------------------------------------------
  const pairs: CausalPair[] = [];
  const wide: { cause: TEvent; effect: TEvent; delta: number; unique: boolean }[] = [];
  const deltasByDir = new Map<string, { cause: TEvent; effect: TEvent; delta: number; rule: string }[]>();
  const claimEvents = allEvents.filter((t) => t.claim && t.claim !== 'log_integrity_event');
  const nearest = (effect: TEvent, cands: TEvent[], win: number) => cands.filter((c) => c.evidenceId !== effect.evidenceId && Math.abs(c.normalized - effect.normalized) <= win)
    .sort((a, b) => Math.abs(a.normalized - effect.normalized) - Math.abs(b.normalized - effect.normalized))[0];
  const srcOf = (id: string) => evidence.find((e) => id.startsWith(e.id + '#'))?.events.find((e) => e.id === id);
  const addPair = (rule: string, cause: TEvent, effect: TEvent) => {
    const delta = effect.normalized - cause.normalized, U = cause.halfWidthMs + effect.halfWidthMs;
    pairs.push({ rule, causeId: cause.id, effectId: effect.id, deltaMs: delta, uncertaintyMs: U, order: delta > U ? 'established' : delta < -U ? 'violated' : 'not-established' });
    const k = `${cause.evidenceId}>${effect.evidenceId}`;
    (deltasByDir.get(k) ?? deltasByDir.set(k, []).get(k)!).push({ cause, effect, delta, rule });
  };
  const authCauses = claimEvents.filter((t) => (t.claim === 'auth_granted' || t.claim === 'auth_denied') && evKind.get(t.evidenceId) === 'authentication');
  for (const eff of claimEvents) {
    if ((eff.claim === 'auth_granted' || eff.claim === 'auth_denied') && evKind.get(eff.evidenceId) === 'application' && eff.actor) {
      const same = authCauses.filter((a) => a.actor === eff.actor && a.claim === eff.claim);
      const c = nearest(eff, authCauses.filter((a) => a.actor === eff.actor), 60_000);
      if (c) addPair('authentication decision → application result', c, eff);
      else { const w = nearest(eff, same, 15 * 3_600_000); if (w) wide.push({ cause: w, effect: eff, delta: eff.normalized - w.normalized, unique: same.length === 1 && claimEvents.filter((x) => x.evidenceId === eff.evidenceId && x.actor === eff.actor && x.claim === eff.claim).length === 1 }); }
    }
    if (eff.claim === 'data_access' || eff.claim === 'data_change') {
      const sess = srcOf(eff.id)?.session;
      const grants = claimEvents.filter((a) => a.claim === 'auth_granted');
      const c = sess ? nearest(eff, grants.filter((a) => srcOf(a.id)?.session === sess), 3_600_000) : eff.actor ? nearest(eff, grants.filter((a) => a.actor === eff.actor), 60_000) : undefined;
      if (c) addPair('login granted → data activity', c, eff);
    }
    if (eff.claim === 'audit_entry') {
      const rec = srcOf(eff.id)?.record;
      if (rec) { const c = nearest(eff, claimEvents.filter((a) => (a.claim === 'data_change' || a.claim === 'data_access') && srcOf(a.id)?.record === rec), 120_000); if (c) addPair('data activity → audit entry', c, eff); }
    }
  }

  const pairIssueKey = new Set<string>();
  for (const p of pairs) {
    const c = byId.get(p.causeId)!, e = byId.get(p.effectId)!;
    const inContradiction = analysis.clusters.some((cl) => cl.contradictions.some((x) => (x.a.eventId === c.id || x.b.eventId === c.id) && (x.a.eventId === e.id || x.b.eventId === e.id)));
    if (p.order === 'violated') {
      const implied = -p.deltaMs - p.uncertaintyMs;
      addIssue({ kind: 'causal-violation', severity: 'high', basis: 'inferred', title: `${e.evidenceName} records the effect before its cause`, impliedOffsetMs: implied,
        detail: `Rule: ${p.rule}. ${e.evidenceName} line ${e.line} (${e.tsRaw}) is ${fmtDelta(-p.deltaMs)} BEFORE ${c.evidenceName} line ${c.line} (${c.tsRaw}), beyond the combined uncertainty of ±${fmtDelta(p.uncertaintyMs)}. Either one clock is off by at least ${fmtDelta(Math.max(implied, 0))}, or a record was altered.`,
        eventIds: [c.id, e.id], evidenceIds: [c.evidenceId, e.evidenceId], start: Math.min(c.normalized, e.normalized), end: Math.max(c.normalized, e.normalized) });
    } else if (p.order === 'not-established' && inContradiction && !pairIssueKey.has(`${c.id}|${e.id}`)) {
      pairIssueKey.add(`${c.id}|${e.id}`);
      addIssue({ kind: 'order-indeterminate', severity: 'low', basis: 'inferred', title: 'Order of two related records cannot be established',
        detail: `Rule: ${p.rule}. ${c.evidenceName} (${c.tsRaw}) and ${e.evidenceName} (${e.tsRaw}) are ${fmtDelta(Math.abs(p.deltaMs))} apart, inside their combined uncertainty of ±${fmtDelta(p.uncertaintyMs)}. Timestamps alone cannot say which really came first, so conclusions that depend on this order are not established.`,
        eventIds: [c.id, e.id], evidenceIds: [c.evidenceId, e.evidenceId], start: Math.min(c.normalized, e.normalized), end: Math.max(c.normalized, e.normalized) });
    }
  }

  const sources: SourceClock[] = evidence.map((ev) => {
    const list = perFile.get(ev.id)!;
    const basis: SourceClock['basis'] = {};
    list.forEach((t) => { basis[t.basis] = (basis[t.basis] ?? 0) + 1; });
    const offsets: OffsetEstimate[] = [];
    for (const [k, v] of deltasByDir) {
      const [a, b] = k.split('>');
      if (a !== ev.id && b !== ev.id) continue;
      const ds = v.map((x) => x.delta);
      offsets.push({ vsId: a === ev.id ? b : a, vsName: evName.get(a === ev.id ? b : a) ?? '', n: ds.length, medianMs: a === ev.id ? median(ds) : -median(ds), minMs: Math.min(...ds), maxMs: Math.max(...ds), rule: v[0].rule });
    }
    return { evidenceId: ev.id, name: ev.name, events: list.length, first: list[0]?.normalized ?? 0, last: Math.max(0, ...list.map((t) => t.windowEnd ?? t.normalized)), basis, toleranceMs: NOMINAL_CLOCK_TOLERANCE_MS, offsets };
  });

  for (const [k, v] of deltasByDir) {
    const [a, b] = k.split('>');
    const ds = v.map((x) => x.delta), med = median(ds), U = v[0].cause.halfWidthMs + v[0].effect.halfWidthMs;
    const abs = Math.abs(med), half = 30 * 60_000;
    if (abs >= half - 60_000 && Math.abs(abs - Math.round(abs / half) * half) <= 120_000) {
      addIssue({ kind: 'timezone', severity: 'high', basis: 'inferred', title: `${evName.get(a)} and ${evName.get(b)} differ by about ${fmtDelta(Math.round(abs / half) * half)}`,
        detail: `Records that should be seconds apart (${v[0].rule}) are ${fmtDelta(abs)} apart. A difference this close to a whole timezone step usually means one source logs local time while the other logs UTC.`, eventIds: v.flatMap((x) => [x.cause.id, x.effect.id]), evidenceIds: [a, b], start: Math.min(...v.map((x) => x.cause.normalized)), end: Math.max(...v.map((x) => x.effect.normalized)), impliedOffsetMs: med });
      continue;
    }
    if (v.length >= 2 && ds.every((d) => d < -U) && Math.max(...ds) - Math.min(...ds) <= Math.max(2000, 0.2 * abs)) {
      addIssue({ kind: 'clock-offset', severity: 'medium', basis: 'inferred', title: `Consistent offset between ${evName.get(b)} and ${evName.get(a)}`, impliedOffsetMs: med,
        detail: `${v.length} independent record pairs all show ${evName.get(b)} about ${fmtDelta(abs)} behind ${evName.get(a)}. A steady offset points to clock skew rather than selective editing, but this is an inference from ${v.length} pairs.`, eventIds: v.flatMap((x) => [x.cause.id, x.effect.id]), evidenceIds: [a, b], start: Math.min(...v.map((x) => x.cause.normalized)), end: Math.max(...v.map((x) => x.effect.normalized)) });
    }
    if (v.length >= 3) {
      const s = [...v].sort((x, y) => x.cause.normalized - y.cause.normalized).map((x) => x.delta);
      const up = s.every((d, i) => i === 0 || d >= s[i - 1]), down = s.every((d, i) => i === 0 || d <= s[i - 1]);
      if ((up || down) && Math.abs(last(s)! - s[0]) > 2 * U) addIssue({ kind: 'clock-drift', severity: 'medium', basis: 'inferred', title: `Offset between ${evName.get(a)} and ${evName.get(b)} is growing`, impliedOffsetMs: last(s)! - s[0],
        detail: `Across ${s.length} record pairs the gap moves from ${fmtDelta(s[0])} to ${fmtDelta(last(s)!)} (${last(s)! >= s[0] ? 'widening' : 'narrowing'}). That pattern is typical of a drifting clock.`, eventIds: v.flatMap((x) => [x.cause.id, x.effect.id]), evidenceIds: [a, b], start: Math.min(...v.map((x) => x.cause.normalized)), end: Math.max(...v.map((x) => x.effect.normalized)) });
    }
  }

  // wide-window pass: a source that is a whole timezone step away never pairs within 60 s ------------------------------
  const wideBy = new Map<string, typeof wide>();
  for (const w of wide) { const k = `${w.cause.evidenceId}>${w.effect.evidenceId}`; (wideBy.get(k) ?? wideBy.set(k, []).get(k)!).push(w); }
  for (const [k, v] of wideBy) {
    const [a, b] = k.split('>'), half = 30 * 60_000, ds = v.map((x) => x.delta), m = median(ds), abs = Math.abs(m);
    const tzLike = abs >= half - 120_000 && abs <= 15 * 3_600_000 && Math.abs(abs - Math.round(abs / half) * half) <= 120_000;
    const consistent = ds.every((d) => Math.abs(d - m) <= 120_000);
    if (!tzLike || !consistent || !(v.length >= 2 || v[0].unique)) continue;
    addIssue({ kind: 'timezone', severity: 'high', basis: 'inferred', title: `${evName.get(a)} and ${evName.get(b)} differ by about ${fmtDelta(Math.round(abs / half) * half)}`, impliedOffsetMs: m,
      detail: `${v.length} matching login record${v.length === 1 ? '' : 's'} for the same user are ${fmtDelta(abs)} apart. A difference this close to a whole timezone step usually means one source logs local time while the other logs UTC. This is an inference: it has not been confirmed against either system's configuration.`,
      eventIds: v.flatMap((x) => [x.cause.id, x.effect.id]), evidenceIds: [a, b], start: Math.min(...v.map((x) => x.cause.normalized)), end: Math.max(...v.map((x) => x.effect.normalized)) });
  }

  // 5. activity after a session was closed ---------------------------------------------------------------------------
  const ended = new Map<string, TEvent>();
  for (const ev of evidence) for (const e of ev.events) {
    if (!e.session || !/session\s+(closed|ended|terminated|expired)/i.test(e.message)) continue;
    const t = byId.get(e.id)!; const cur = ended.get(e.session); if (!cur || t.normalized < cur.normalized) ended.set(e.session, t);
  }
  for (const ev of evidence) for (const e of ev.events) {
    const end = e.session ? ended.get(e.session) : undefined; if (!end || e.id === end.id) continue;
    const t = byId.get(e.id)!;
    if (t.normalized > end.normalized + t.halfWidthMs + end.halfWidthMs) addIssue({ kind: 'post-session', severity: 'high', basis: 'inferred', title: `Activity in session ${e.session} after it ended`,
      detail: `${t.evidenceName} line ${t.line} shows activity in session ${e.session} ${fmtDelta(t.normalized - end.normalized)} after ${end.evidenceName} recorded it closed.`, eventIds: [end.id, t.id], evidenceIds: [end.evidenceId, t.evidenceId], start: end.normalized, end: t.normalized });
  }

  // 6. engine contradictions, surfaced on the same axis ---------------------------------------------------------------
  for (const cl of analysis.clusters) for (const x of cl.contradictions) {
    if (!byId.has(x.a.eventId) || !byId.has(x.b.eventId)) continue;
    addIssue({ kind: 'contradiction', severity: x.severity === 'high' || x.severity === 'critical' ? 'high' : 'medium', basis: 'observed', title: x.title, detail: x.explanation,
      eventIds: [x.a.eventId, x.b.eventId], evidenceIds: [x.a.evidenceId, x.b.evidenceId], start: Math.min(x.a.ts, x.b.ts), end: Math.max(x.a.ts, x.b.ts) });
  }

  const sorted = allEvents.sort((a, b) => a.normalized - b.normalized || a.evidenceId.localeCompare(b.evidenceId) || a.line - b.line);
  const notes = [
    `Intervals assume every host clock is within ±${NOMINAL_CLOCK_TOLERANCE_MS / 1000} s of true time. That is an assumption, not a measurement.`,
    pairs.length ? `${pairs.length} cross-source record pair${pairs.length === 1 ? '' : 's'} were used to test ordering and measure clock offsets.` : 'No cross-source record pairs were available, so no clock offset could be measured.',
  ];
  return {
    events: sorted.slice(0, MAX_TEMPORAL_EVENTS), truncated: sorted.length > MAX_TEMPORAL_EVENTS,
    issues: issues.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id)), sources, pairs, notes,
    span: sorted.length ? { start: sorted[0].normalized, end: Math.max(...sorted.map((t) => t.windowEnd ?? t.normalized)) } : null,
  };
}
