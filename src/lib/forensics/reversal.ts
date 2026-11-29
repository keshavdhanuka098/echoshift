/**
 * Incident timeline attack reversal.
 * Starts from one suspicious event and walks backwards through records that share an identifier with it (session,
 * user, device, IP address or data record). Every step is a record that appears in a log. What is INFERRED is the
 * link between steps and the "entry point" label, and both are marked as such. Nothing here is a confirmed attack path.
 */
import type { Analysis } from './consistency';
import { suspiciousEventIds } from './graph';
import { CLAIM_SHORT, SOURCE_LABEL } from './sources';
import { buildTimeline } from './timeline';
import type { Confirmation, EvidenceItem, LogEvent, SourceKind } from './types';

export type StepKind = 'observed' | 'inferred' | 'missing' | 'confirmed';
export interface Link { certainty: 'direct' | 'inferred'; via: string; basis: string }
export interface RStep {
  id: string; kind: StepKind; ts: number; title: string; detail: string; depth: number;
  evidenceId?: string; evidenceName?: string; eventId?: string; line?: number; host?: string; sourceKind?: SourceKind;
  link?: Link; suspicious: boolean; direction: 'before' | 'anchor' | 'after'; evidenceIds: string[];
}
export interface Reversal {
  anchorId: string; steps: RStep[]; after: RStep[];
  firstSuspicious?: RStep;
  entryPoint?: { step: RStep; reasons: string[]; confidence: 'low' | 'medium' };
  users: string[]; devices: string[]; ips: string[]; services: { host: string; source: string }[];
  dependencies: { evidenceId: string; name: string; stepIds: string[] }[];
}
export interface Anchor { id: string; ts: number; title: string; evidenceName: string; reason: string; score: number }

export const LOOKBACKS = [
  { id: '15m', label: '15 min', ms: 15 * 60_000 }, { id: '1h', label: '1 hour', ms: 3_600_000 },
  { id: '6h', label: '6 hours', ms: 6 * 3_600_000 }, { id: '24h', label: '24 hours', ms: 24 * 3_600_000 }, { id: 'all', label: 'All evidence', ms: Infinity },
];
const isPrivate = (ip?: string) => !!ip && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const keysOf = (e: LogEvent): { k: string; label: string; strength: 'strong' | 'weak' }[] => {
  const k: { k: string; label: string; strength: 'strong' | 'weak' }[] = [];
  if (e.session) k.push({ k: `s:${e.session}`, label: `session ${e.session}`, strength: 'strong' });
  if (e.actor) k.push({ k: `u:${e.actor}`, label: `user ${e.actor}`, strength: 'strong' });
  if (e.device) k.push({ k: `d:${e.device}`, label: `device ${e.device}`, strength: 'strong' });
  if (e.record) k.push({ k: `r:${e.record}`, label: `record ${e.record}`, strength: 'strong' });
  if (e.ip) k.push({ k: `i:${e.ip}`, label: `address ${e.ip}`, strength: 'weak' });
  return k;
};
const FLAG_CLAIMS = new Set(['auth_denied', 'log_integrity_event']);

/** Events worth starting a reversal from, most suspicious first. */
export function findAnchors(evidence: EvidenceItem[], analysis: Analysis): Anchor[] {
  const sus = suspiciousEventIds(analysis, evidence);
  const out: Anchor[] = [];
  for (const ev of evidence) for (const e of ev.events) {
    let score = 0; const why: string[] = [];
    if (sus.has(e.id)) { score += 3; why.push('part of a contradiction or missing-record finding'); }
    if (e.claim === 'data_change') { score += 2; why.push('changes data'); }
    else if (e.claim === 'data_access') { score += 1; why.push('accesses data'); }
    if (e.level === 'alert') { score += 2; why.push('logged at alert level'); }
    if (e.claim === 'log_integrity_event') { score += 2; why.push('log integrity event'); }
    if (score >= 3 || (score >= 2 && sus.has(e.id))) out.push({ id: e.id, ts: e.ts, title: e.message.slice(0, 90), evidenceName: ev.name, reason: why.join('; '), score });
  }
  return out.sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, 40);
}

export function buildReversal(evidence: EvidenceItem[], analysis: Analysis, confirmations: Confirmation[], anchorId: string,
  opts: { lookbackMs?: number; afterMs?: number; exclude?: ReadonlySet<string> } = {}): Reversal | null {
  const { lookbackMs = 6 * 3_600_000, afterMs = 3_600_000, exclude = new Set<string>() } = opts;
  const usable = evidence.filter((e) => !exclude.has(e.id));
  const all = usable.flatMap((ev) => ev.events.map((e) => ({ e, ev })));
  const anchor = all.find((x) => x.e.id === anchorId);
  if (!anchor) return null;
  const sus = suspiciousEventIds(analysis, evidence);
  const A = anchor.e.ts;

  const walk = (dir: 'before' | 'after', horizon: number, maxDepth: number) => {
    const inWin = (t: number) => (dir === 'before' ? t <= A && A - t <= horizon : t >= A && t - A <= horizon);
    const pool = all.filter((x) => x.e.id !== anchorId && inWin(x.e.ts) && (x.e.claim || x.e.actor || x.e.ip || x.e.session || x.e.device));
    const keys = new Map<string, string>(); // key -> label, keys known so far
    const depthOf = new Map<string, number>([[anchorId, 0]]);
    keysOf(anchor.e).forEach((k) => keys.set(k.k, k.label));
    const found = new Map<string, { x: (typeof all)[number]; depth: number; link: Link }>();
    for (let d = 1; d <= maxDepth; d++) {
      const add: typeof found = new Map();
      for (const x of pool) {
        if (found.has(x.e.id)) continue;
        const hit = keysOf(x.e).find((k) => keys.has(k.k));
        if (!hit) continue;
        const direct = hit.strength === 'strong';
        add.set(x.e.id, { x, depth: d, link: { certainty: direct ? 'direct' : 'inferred', via: keys.get(hit.k)!, basis: direct ? `Shares ${keys.get(hit.k)} with a record already in the chain` : `Shares only ${keys.get(hit.k)} with the chain. A shared address can belong to a different person, so this link is inferred` } });
      }
      if (!add.size) break;
      add.forEach((v, id) => { found.set(id, v); depthOf.set(id, d); keysOf(v.x.e).forEach((k) => { if (k.strength === 'strong') keys.set(k.k, k.label); }); });
    }
    return found;
  };

  const mk = (x: (typeof all)[number], depth: number, direction: RStep['direction'], link?: Link): RStep => ({
    id: x.e.id, kind: 'observed', ts: x.e.ts, title: x.e.claim ? CLAIM_SHORT[x.e.claim] : x.e.message.slice(0, 70), detail: x.e.message, depth,
    evidenceId: x.ev.id, evidenceName: x.ev.name, eventId: x.e.id, line: x.e.line, host: x.e.host, sourceKind: x.ev.sourceKind, link,
    suspicious: sus.has(x.e.id) || x.e.level !== 'info' || (!!x.e.claim && FLAG_CLAIMS.has(x.e.claim)), direction, evidenceIds: [x.ev.id],
  });
  const before = [...walk('before', lookbackMs, 3).values()].map((v) => mk(v.x, v.depth, 'before', v.link));
  const afterSteps = [...walk('after', afterMs, 2).values()].map((v) => mk(v.x, v.depth, 'after', v.link));
  const anchorStep = mk(anchor, 0, 'anchor');
  anchorStep.suspicious = true;

  // engine inferences and missing records that touch the chain's evidence within its time range
  const chainEv = new Set([anchorStep, ...before].flatMap((s) => s.evidenceIds));
  const lo = Math.min(A, ...before.map((s) => s.ts));
  const extra: RStep[] = buildTimeline(usable, analysis, confirmations).filter((t) => t.type !== 'observed' && t.ts >= lo - 1 && t.ts <= A + 1 &&
    (t.evidenceIds.some((id) => chainEv.has(id)) || t.type === 'missing')).map((t) => ({
    id: t.id, kind: t.type as StepKind, ts: t.ts, title: t.title, detail: t.detail, depth: 1, evidenceIds: t.evidenceIds, suspicious: t.flagged, direction: (t.ts > A ? 'after' : 'before') as 'before' | 'after',
    link: { certainty: 'inferred' as const, via: t.type === 'missing' ? 'expected record' : 'engine inference', basis: t.type === 'missing' ? 'Expected by the engine but absent from the evidence' : 'Derived from observed records; not itself a logged event' },
  }));

  const steps = [anchorStep, ...before, ...extra.filter((x) => x.direction === 'before')].sort((a, b) => b.ts - a.ts || a.depth - b.depth);
  const observedBefore = [...before, anchorStep].filter((s) => s.kind === 'observed').sort((a, b) => a.ts - b.ts);

  const firstSuspicious = observedBefore.find((s) => s.suspicious && s.sourceKind !== 'network') ?? observedBefore.find((s) => s.suspicious);

  // entry point candidate: earliest record carrying the anchor's identity, preferring external addresses / unregistered devices
  let entryPoint: Reversal['entryPoint'];
  const idEv = (s: RStep) => all.find((x) => x.e.id === s.id)!.e;
  const direct = observedBefore.filter((s) => idEv(s).claim !== 'session_absent' && s.link?.certainty !== 'inferred');
  const nonWindow = direct.length ? direct : observedBefore.filter((s) => idEv(s).claim !== 'session_absent');
  const ext = nonWindow.find((s) => { const e = idEv(s); return (!!e.ip && !isPrivate(e.ip)) || /unregistered|unknown/i.test(e.device ?? ''); });
  const pick = ext ?? nonWindow[0];
  if (pick) {
    const e = idEv(pick), reasons: string[] = [];
    if (ext) reasons.push(`First record in the chain from ${e.ip && !isPrivate(e.ip) ? `an address outside private ranges (${e.ip})` : `an unregistered device (${e.device})`}`);
    else reasons.push('Earliest record in the chain that carries the same user, session, device or address as the incident');
    if (e.claim) reasons.push(`Event type: ${CLAIM_SHORT[e.claim]}`);
    reasons.push(`Recorded by ${SOURCE_LABEL[pick.sourceKind!]}${pick.host ? ` (${pick.host})` : ''}`);
    reasons.push('This is the earliest point the evidence reaches. Earlier activity may exist in logs that were not collected');
    entryPoint = { step: pick, reasons, confidence: ext ? 'medium' : 'low' };
  }

  const people = new Set<string>(), devs = new Set<string>(), ips = new Set<string>(), svc = new Map<string, string>();
  for (const s of [anchorStep, ...before, ...afterSteps]) {
    const x = all.find((y) => y.e.id === s.id); if (!x) continue;
    if (x.e.actor) people.add(x.e.actor); if (x.e.device) devs.add(x.e.device); if (x.e.ip) ips.add(x.e.ip);
    if (x.e.host) svc.set(x.e.host, SOURCE_LABEL[x.ev.sourceKind]);
  }
  const deps = evidence.map((ev) => ({ evidenceId: ev.id, name: ev.name, stepIds: [...new Set([...steps, ...afterSteps, ...extra].filter((s) => s.evidenceIds.includes(ev.id)).map((s) => s.id))] })).filter((d) => d.stepIds.length);
  return { anchorId, steps, after: [...afterSteps, ...extra.filter((x) => x.direction === 'after')].sort((a, b) => a.ts - b.ts), firstSuspicious, entryPoint, users: [...people], devices: [...devs], ips: [...ips], services: [...svc].map(([host, source]) => ({ host, source })), dependencies: deps };
}
