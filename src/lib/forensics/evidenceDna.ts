/**
 * Evidence DNA: deterministic visual identity, per-record hashes, correlation and lineage for evidence files.
 * Hashes are real SHA-256 (WebCrypto). A hash shows the bytes match some other copy of the bytes. It does NOT show
 * the original evidence was authentic or unaltered before it was first hashed.
 */
import type { Analysis } from './consistency';
import { sha256Text } from './parser';
import { buildTimeline } from './timeline';
import type { Confirmation, EvidenceItem } from './types';

export const HASH_LIMITS = 'A matching hash shows this file is byte-for-byte identical to whatever the hash was computed from. It does not prove that source was authentic, complete or unaltered before it was first hashed. Only a reference hash taken independently at collection (from the source system or a SIEM) supports that, and even then only for the copy it was taken from.';

/** 6x6 mirrored cell grid plus colours, all derived from the hash, so identical bytes always look identical. */
export function dnaGlyph(hash: string) {
  const nib = (i: number) => parseInt(hash[i % hash.length] ?? '0', 16) || 0;
  const hue = (i: number) => (((nib(i) << 4) | nib(i + 1)) * 360 / 256) | 0;
  const cells: boolean[][] = [];
  for (let y = 0; y < 6; y++) { const row: boolean[] = []; for (let x = 0; x < 3; x++) row.push(nib(y * 3 + x + 8) % 2 === 1 || (nib(y * 3 + x + 8) > 10)); cells.push([...row, ...[...row].reverse()]); }
  return { cells, hue1: hue(0), hue2: hue(2), hue3: hue(4), bars: Array.from({ length: 32 }, (_, i) => nib(i * 2) + nib(i * 2 + 1)) };
}

export async function manifestHash(evidence: EvidenceItem[]): Promise<string> {
  const lines = [...evidence].sort((a, b) => a.name.localeCompare(b.name) || a.sha256.localeCompare(b.sha256)).map((e) => `${e.name}\t${e.sha256}`);
  return sha256Text(lines.join('\n'));
}
/** SHA-256 of each raw log line (real), keyed by event id. */
export async function lineHashes(ev: EvidenceItem, limit = 300): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const evs = ev.events.slice(0, limit);
  const hs = await Promise.all(evs.map((e) => sha256Text(e.raw)));
  evs.forEach((e, i) => { out[e.id] = hs[i]; });
  return out;
}

export interface Correlation { evidenceId: string; name: string; via: string[]; conflicts: number; agreements: number }
export function correlatedEvidence(evId: string, evidence: EvidenceItem[], analysis: Analysis): Correlation[] {
  const me = evidence.find((e) => e.id === evId);
  const map = new Map<string, Correlation>();
  const get = (id: string) => { let c = map.get(id); if (!c) { c = { evidenceId: id, name: evidence.find((e) => e.id === id)?.name ?? id, via: [], conflicts: 0, agreements: 0 }; map.set(id, c); } return c; };
  for (const cl of analysis.clusters) {
    for (const x of cl.contradictions) {
      const other = x.a.evidenceId === evId ? x.b.evidenceId : x.b.evidenceId === evId ? x.a.evidenceId : null;
      if (other) { const c = get(other); c.conflicts++; if (!c.via.includes(x.title)) c.via.push(x.title); }
    }
    for (const x of cl.relations) {
      const other = x.a.evidenceId === evId ? x.b.evidenceId : x.b.evidenceId === evId ? x.a.evidenceId : null;
      if (other) { const c = get(other); c.agreements++; if (!c.via.includes(x.title)) c.via.push(x.title); }
    }
  }
  if (me) {
    const ids = (e: EvidenceItem) => new Set(e.events.flatMap((x) => [x.actor && `user ${x.actor}`, x.session && `session ${x.session}`, x.record && `record ${x.record}`, x.device && `device ${x.device}`].filter(Boolean) as string[]));
    const mine = ids(me);
    for (const o of evidence) if (o.id !== evId) {
      const shared = [...ids(o)].filter((k) => mine.has(k));
      if (shared.length) { const c = get(o.id); shared.slice(0, 4).forEach((s) => { const t = `shared ${s}`; if (!c.via.includes(t)) c.via.push(t); }); }
    }
  }
  return [...map.values()].sort((a, b) => b.conflicts - a.conflicts || b.agreements - a.agreements);
}

export interface Stage { id: 'collection' | 'normalisation' | 'correlation' | 'investigation'; title: string; status: 'done' | 'partial' | 'none'; facts: [string, string][]; caveat?: string }
export function lineage(ev: EvidenceItem, evidence: EvidenceItem[], analysis: Analysis, cfs: Confirmation[]): Stage[] {
  const withClaim = ev.events.filter((e) => e.claim).length;
  const corr = correlatedEvidence(ev.id, evidence, analysis);
  const inClusters = analysis.clusters.filter((c) => c.sourceIds.includes(ev.id));
  const tl = buildTimeline(evidence, analysis, cfs).filter((t) => t.evidenceIds.includes(ev.id));
  const conf = cfs.filter((c) => c.evidenceIds.includes(ev.id));
  const unit = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;
  return [
    { id: 'collection', title: 'Collection', status: 'done', caveat: ev.integrity === 'verified' ? undefined : 'No independent reference hash. Provenance before ingestion is unverified.',
      facts: [['Received from', ev.uploadedBy], ['Ingested', new Date(ev.ingestedAt).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'], ['Size', `${ev.size} bytes`], ['SHA-256', ev.sha256.slice(0, 20) + '…'], ['Reference hash', ev.referenceSha256 ? (ev.referenceSha256 === ev.sha256 ? 'supplied, matches' : 'supplied, DOES NOT match') : 'none supplied']] },
    { id: 'normalisation', title: 'Normalisation', status: ev.parsedLines === ev.lineCount ? 'done' : 'partial', caveat: ev.anomalies.length ? `${unit(ev.anomalies.length, 'anomaly')} recorded while parsing` : undefined,
      facts: [['Format', ev.format.toUpperCase()], ['Lines parsed', `${ev.parsedLines} of ${ev.lineCount}`], ['Timestamps', 'normalised to UTC' + (ev.events.some((e) => e.tsAssumedUtc) ? ' (some assumed)' : '')], ['Events classified', `${withClaim} of ${ev.events.length}`], ['Source identified as', `${ev.sourceName} (${ev.sourceConfidence} confidence)`]] },
    { id: 'correlation', title: 'Correlation', status: inClusters.length ? 'done' : 'none', caveat: inClusters.length ? undefined : 'No activity in this file appears in two or more sources, so nothing was cross-checked.',
      facts: [['Activity clusters', String(inClusters.length)], ['Contradictions involving it', String(corr.reduce((n, c) => n + c.conflicts, 0))], ['Agreements', String(corr.reduce((n, c) => n + c.agreements, 0))], ['Correlated files', corr.length ? corr.map((c) => c.name).join(', ') : 'none']] },
    { id: 'investigation', title: 'Investigation', status: tl.length || conf.length ? 'done' : 'none', caveat: undefined,
      facts: [['Timeline entries', String(tl.length)], ['Flagged entries', String(tl.filter((t) => t.flagged).length)], ['Analyst findings citing it', String(conf.length)]] },
  ];
}

/** Metadata changes recorded in this browser session store. Evidence bytes are never edited; only metadata can change. */
export interface CustodyEntry { at: number; kind: 'verified' | 'reference_set' | 'source_reassigned' | 'trust_marked'; detail: string }
export function history(ev: EvidenceItem, extra: CustodyEntry[] = []): { at: number; label: string; detail: string }[] {
  const base = [{ at: ev.ingestedAt, label: 'Ingested', detail: `Hashed and parsed${ev.isDemo ? ' (seeded demo record)' : ` by ${ev.uploadedBy}`}` }];
  const L = { verified: 'Re-verified', reference_set: 'Reference hash set', source_reassigned: 'Source reassigned', trust_marked: 'Trust status changed' } as const;
  return [...base, ...extra.map((x) => ({ at: x.at, label: L[x.kind], detail: x.detail }))].sort((a, b) => a.at - b.at);
}
