import type { Analysis } from './consistency';
import { CLAIM_SHORT } from './sources';
import type { Confirmation, EvidenceItem } from './types';
import { suspiciousEventIds } from './graph';

export type TLType = 'observed' | 'inferred' | 'missing' | 'confirmed';
export interface TLItem {
  id: string; type: TLType; ts: number; lane: string; title: string; detail: string;
  flagged: boolean; confidence?: number; basis: string[]; evidenceIds: string[]; eventIds: string[];
}
export const TL_META: Record<TLType, { label: string; hint: string }> = {
  observed: { label: 'Observed', hint: 'Recorded directly in a source log' },
  inferred: { label: 'Inferred', hint: 'Derived by the engine from observed records; not directly recorded' },
  missing: { label: 'Missing', hint: 'Expected by the engine but absent from the evidence' },
  confirmed: { label: 'Confirmed manipulation', hint: 'Confirmed by an analyst with a rationale and 2+ evidence items' },
};

export function buildTimeline(evidence: EvidenceItem[], analysis: Analysis, confirmations: Confirmation[], showAll = false): TLItem[] {
  const sus = suspiciousEventIds(analysis, evidence);
  const out: TLItem[] = [];
  const evName = new Map(evidence.map((e) => [e.id, e]));

  let plain = 0;
  for (const ev of evidence) for (const e of ev.events) {
    if (!e.claim && !showAll) continue;
    if (!e.claim && plain++ > 400) continue;
    out.push({
      id: `obs:${e.id}`, type: 'observed', ts: e.ts, lane: ev.sourceName,
      title: e.claim ? CLAIM_SHORT[e.claim] : e.message.slice(0, 80),
      detail: e.message, flagged: sus.has(e.id) || e.level !== 'info', basis: [e.raw], evidenceIds: [ev.id], eventIds: [e.id],
    });
  }

  for (const c of analysis.clusters) {
    const conflict = c.contradictions.find((x) => x.rule === 'auth-conflict');
    if (conflict) out.push({
      id: `inf:${c.id}:auth`, type: 'inferred', ts: Math.min(conflict.a.ts, conflict.b.ts), lane: 'Engine inference', flagged: true,
      title: 'Authentication outcome is indeterminate',
      detail: `${conflict.a.sourceName} and ${conflict.b.sourceName} disagree about one login attempt. The evidence cannot establish whether the user was legitimately authenticated.`,
      confidence: conflict.a.reliability.value * conflict.b.reliability.value,
      basis: [conflict.a.eventId, conflict.b.eventId], evidenceIds: [conflict.a.evidenceId, conflict.b.evidenceId], eventIds: [conflict.a.eventId, conflict.b.eventId],
    });
    for (const r of c.relations.filter((x) => x.rule === 'grant-then-access')) out.push({
      id: `inf:${c.id}:chain:${r.b.eventId}`, type: 'inferred', ts: r.b.ts - 1, lane: 'Engine inference', flagged: false,
      title: 'Data activity likely executed within the user session',
      detail: `${r.b.sourceName} activity followed a login in the same session, so it was probably performed on behalf of ${r.a.actor ?? 'the user'} (possibly through a service account). Inferred from session context, not directly logged.`,
      confidence: r.a.reliability.value * r.b.reliability.value, basis: [r.a.eventId, r.b.eventId], evidenceIds: [r.a.evidenceId, r.b.evidenceId], eventIds: [r.a.eventId, r.b.eventId],
    });
    const pr = c.contradictions.find((x) => x.rule === 'physical-remote');
    if (pr) out.push({
      id: `inf:${c.id}:presence`, type: 'inferred', ts: pr.b.ts, lane: 'Engine inference', flagged: true,
      title: 'Remote session may not belong to the person on site',
      detail: 'A remote session from an external address overlaps with a physical badge-in by the same user. Possible explanations include credential sharing, a second person, or a legitimate VPN from a personal device.',
      confidence: pr.a.reliability.value * pr.b.reliability.value, basis: [pr.a.eventId, pr.b.eventId], evidenceIds: [pr.a.evidenceId, pr.b.evidenceId], eventIds: [pr.a.eventId, pr.b.eventId],
    });
    for (const m of c.missing) out.push({
      id: `mis:${m.id}`, type: 'missing', ts: m.ts + 1, lane: 'Expected evidence', flagged: m.real, title: m.title, detail: m.detail,
      basis: [], evidenceIds: [], eventIds: [],
    });
  }

  for (const ev of evidence) {
    const seq = ev.events.filter((e) => e.seq !== undefined);
    for (let i = 1; i < seq.length; i++) {
      const gap = seq[i].seq! - seq[i - 1].seq!;
      if (gap > 1) out.push({
        id: `mis:gap:${seq[i].id}`, type: 'missing', ts: Math.round((seq[i].ts + seq[i - 1].ts) / 2), lane: 'Expected evidence', flagged: true,
        title: `${gap - 1} log entries missing (seq ${seq[i - 1].seq} → ${seq[i].seq})`,
        detail: `${evName.get(ev.id)?.name}: sequence numbers jump, so entries between ${new Date(seq[i - 1].ts).toISOString().slice(11, 19)} and ${new Date(seq[i].ts).toISOString().slice(11, 19)} UTC were deleted, never written, or are in another file.`,
        basis: [seq[i - 1].id, seq[i].id], evidenceIds: [ev.id], eventIds: [seq[i - 1].id, seq[i].id],
      });
    }
  }

  for (const cf of confirmations) out.push({
    id: `cf:${cf.id}`, type: 'confirmed', ts: cf.ts, lane: 'Analyst confirmation', flagged: true, title: cf.title,
    detail: `${cf.note}\n\nConfirmed by ${cf.by} on ${new Date(cf.at).toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
    basis: cf.evidenceIds, evidenceIds: cf.evidenceIds, eventIds: [],
  });

  return out.sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));
}
