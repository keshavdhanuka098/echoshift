/**
 * Investigation blind-spot detection.
 *
 * Ten evidence categories feed ten investigative questions. A question is ANSWERABLE only when every category it needs
 * has at least one usable (not compromised / modified) evidence file whose observed span touches the incident window.
 * Completeness is the plain count of answerable questions out of ten: no weighting, no invented percentage.
 *
 * "What cannot be established" and "what would help" are curated forensic guidance (basis: inferred), not findings
 * extracted from the logs.
 */
import type { Analysis } from '../consistency';
import type { EvidenceItem } from '../types';
import { isUsable, type CategoryId, type TrustState } from './types';

export interface CategoryDef { id: CategoryId; label: string; short: string; cannotEstablish: string[]; wouldHelp: string[]; collect: string; rules: string[] }

export const CATEGORIES_DEF: CategoryDef[] = [
  { id: 'authentication', label: 'Authentication logs', short: 'identity provider decisions', rules: ['auth-conflict', 'access-after-denial'],
    cannotEstablish: ['Whether a credential was accepted, which factor was used, and from where'], wouldHelp: ['Identity provider / SSO / directory logs for the window'], collect: 'Identity provider or directory authentication logs' },
  { id: 'application', label: 'Application logs', short: 'application behaviour', rules: ['auth-conflict', 'login-no-session'],
    cannotEstablish: ['What the application did with an identity decision, and whether a session or token was issued'], wouldHelp: ['Application and web server logs for the same window'], collect: 'Application / web server logs' },
  { id: 'database', label: 'Database logs', short: 'data-layer activity', rules: ['access-after-denial', 'access-no-session'],
    cannotEstablish: ['Whether data was actually read or changed, and by which principal'], wouldHelp: ['Database audit or query logs'], collect: 'Database audit / query logs' },
  { id: 'audit', label: 'Independent audit trail', short: 'a second record of data activity', rules: ['audit-missing'],
    cannotEstablish: ['Whether data activity was recorded by a system independent of the one that performed it, which is the only way to notice a tampered primary log by comparison'], wouldHelp: ['The audit trail or SIEM-forwarded copy of the same logs'], collect: 'Audit trail or SIEM-forwarded copies' },
  { id: 'physical', label: 'Physical access records', short: 'badge and door events', rules: ['physical-remote'],
    cannotEstablish: ['Whether the person was physically on site when remote activity occurred'], wouldHelp: ['Badge reader and door controller logs'], collect: 'Badge / door controller logs' },
  { id: 'vpn', label: 'VPN / remote access logs', short: 'remote session origin', rules: ['physical-remote'],
    cannotEstablish: ['Where a remote session originated and which device was used'], wouldHelp: ['VPN gateway logs including device identifiers'], collect: 'VPN gateway logs' },
  { id: 'network_flow', label: 'Network flow / sensor logs', short: 'flow-level network visibility', rules: ['login-no-session', 'access-no-session', 'session-conflict'],
    cannotEstablish: ['Whether the client actually reached the service over a monitored path'], wouldHelp: ['NetFlow / firewall / IDS logs from the segment between client and server'], collect: 'NetFlow, firewall or IDS logs' },
  { id: 'packet_capture', label: 'Network packet capture', short: 'packet-level traffic', rules: ['login-no-session', 'access-no-session', 'session-conflict', 'access-after-denial'],
    cannotEstablish: ['Whether a session existed at packet level, which settles "no session observed" versus a sensor drop', 'What data crossed the wire, and how much'], wouldHelp: ['A text export (tcpdump / Zeek / tshark) of the capture for the window'], collect: 'Packet capture exported as text' },
  { id: 'dns', label: 'DNS records', short: 'name resolution', rules: ['physical-remote'],
    cannotEstablish: ['Whether the client resolved unexpected, lookalike or newly registered domains around the incident'], wouldHelp: ['Resolver / DNS server query logs'], collect: 'DNS resolver query logs' },
  { id: 'endpoint', label: 'Endpoint telemetry', short: 'host process activity', rules: ['auth-conflict', 'access-after-denial', 'access-no-session'],
    cannotEstablish: ['Which process on a host initiated the activity, and whether a person or a script acted', 'Whether a service-account key was used from an unexpected host'], wouldHelp: ['EDR / Sysmon / auditd logs from the hosts named in the evidence'], collect: 'EDR, Sysmon or auditd logs' },
];
export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES_DEF.map((c) => [c.id, c])) as Record<CategoryId, CategoryDef>;

export interface QuestionDef { id: string; question: string; needs: (CategoryId | CategoryId[])[] }
export const QUESTIONS: QuestionDef[] = [
  { id: 'q-auth', question: 'Did the identity provider accept the credential?', needs: ['authentication'] },
  { id: 'q-app', question: 'What did the application do with that decision?', needs: ['application'] },
  { id: 'q-data', question: 'Was data read or changed at the data layer?', needs: ['database'] },
  { id: 'q-audit', question: 'Is there an independent record of the data activity?', needs: ['audit'] },
  { id: 'q-path', question: 'Did the traffic cross a monitored network path?', needs: [['network_flow', 'packet_capture']] },
  { id: 'q-content', question: 'What data crossed the wire, and how much?', needs: ['packet_capture'] },
  { id: 'q-host', question: 'Which process or host action performed the activity?', needs: ['endpoint'] },
  { id: 'q-dns', question: 'Did the client contact unexpected domains?', needs: ['dns'] },
  { id: 'q-presence', question: 'Was the person physically present?', needs: ['physical'] },
  { id: 'q-remote', question: 'Where did the remote session originate, from which device?', needs: ['vpn'] },
];

/* ---------------- category detection ---------------- */
const NAME = {
  packet_capture: /(pcap|tcpdump|wireshark|tshark|packet)/i, dns: /(^|[^a-z])(dns|named|bind|unbound|resolver)([^a-z]|$)/i,
  endpoint: /(edr|endpoint|sysmon|osquery|auditd|crowdstrike|defender|carbonblack)/i,
};
const CONTENT = {
  packet_capture: /\b(tcpdump|tshark|ack=\d+|tcp\s+flags|\[SYN\]|\[PSH, ACK\]|packet\s+capture)\b/i,
  dns: /\b(qtype|nxdomain|rcode=|dns\s+query|query\s+type)\b/i,
  endpoint: /\b(process_create|parentimage|commandline|sysmon|osquery|edr)\b/i,
};
function sample(ev: EvidenceItem) { return ev.events.slice(0, 60).map((e) => e.raw).join('\n') + ' ' + (ev.content ?? '').slice(0, 2000); }

/** Which categories an evidence file provides. Text-matching categories use filename and content markers only. */
export function categoriesOf(ev: EvidenceItem): CategoryId[] {
  const out: CategoryId[] = [];
  const s = sample(ev);
  for (const k of ['packet_capture', 'dns', 'endpoint'] as const) if (NAME[k].test(ev.name) || CONTENT[k].test(s)) out.push(k);
  switch (ev.sourceKind) {
    case 'authentication': out.push('authentication'); break;
    case 'application': out.push('application'); break;
    case 'database': out.push('database'); break;
    case 'audit': out.push('audit'); break;
    case 'access_control': out.push('physical'); break;
    case 'vpn': out.push('vpn'); break;
    case 'network': if (!out.includes('packet_capture')) out.push('network_flow'); break;
    default: break;
  }
  return out;
}

export type CategoryState = 'available' | 'unusable' | 'missing';
export interface CategoryStatus { id: CategoryId; label: string; state: CategoryState; providers: string[]; usableProviders: string[]; spanStart?: number; spanEnd?: number }
export type QuestionState = 'answerable' | 'unusable' | 'out-of-window' | 'missing';
export interface QuestionResult { id: string; question: string; state: QuestionState; needs: CategoryId[]; detail: string }
export interface Impact { level: 'high' | 'medium' | 'low'; reasons: string[] }
export interface BlindSpot { id: CategoryId; label: string; state: 'missing' | 'unusable'; cannotEstablish: string[]; wouldHelp: string[]; collect: string; impact: Impact; affectedFindings: string[] }
export interface CoverageGap { evidenceId: string; name: string; from: number; to: number }
export interface Completeness {
  answerable: number; total: number; ratio: number;
  categoriesAvailable: number; categoriesTotal: number;
  verified: { n: number; total: number }; parsed: { n: number; total: number };
  formula: string;
}
export interface BlindSpotReport { categories: CategoryStatus[]; questions: QuestionResult[]; spots: BlindSpot[]; gaps: CoverageGap[]; completeness: Completeness; window: { start: number; end: number } | null }

export function incidentWindow(evidence: EvidenceItem[], analysis: Analysis): { start: number; end: number } | null {
  const hot = analysis.clusters.filter((c) => c.contradictions.length || c.missing.some((m) => m.real));
  const cl = hot.length ? hot : analysis.clusters;
  if (cl.length) return { start: Math.min(...cl.map((c) => c.start)), end: Math.max(...cl.map((c) => c.end)) };
  const ts = evidence.flatMap((e) => e.events.map((x) => x.ts));
  return ts.length ? { start: Math.min(...ts), end: Math.max(...ts) } : null;
}
const spanOf = (ev: EvidenceItem) => ev.events.length ? { a: Math.min(...ev.events.map((e) => e.ts)), b: Math.max(...ev.events.map((e) => e.windowEnd ?? e.ts)) } : null;
const overlaps = (s: { a: number; b: number } | null, w: { start: number; end: number } | null) => !s || !w || (s.a <= w.end && s.b >= w.start);

/**
 * `evidence` is every file in the case; `trust` decides which of them still count. `hasCategory` (baseline, ignoring marks)
 * separates "never supplied" (missing) from "supplied but unusable".
 */
export function detectBlindSpots(evidence: EvidenceItem[], analysis: Analysis, trust: Record<string, TrustState>): BlindSpotReport {
  const win = incidentWindow(evidence, analysis);
  const categories: CategoryStatus[] = CATEGORIES_DEF.map((d) => {
    const providers = evidence.filter((e) => categoriesOf(e).includes(d.id));
    const usable = providers.filter((e) => isUsable(trust[e.id]?.status ?? 'trusted'));
    const spans = usable.map(spanOf).filter(Boolean) as { a: number; b: number }[];
    return {
      id: d.id, label: d.label, providers: providers.map((e) => e.id), usableProviders: usable.map((e) => e.id),
      state: usable.length ? 'available' : providers.length ? 'unusable' : 'missing',
      spanStart: spans.length ? Math.min(...spans.map((s) => s.a)) : undefined, spanEnd: spans.length ? Math.max(...spans.map((s) => s.b)) : undefined,
    };
  });
  const cat = Object.fromEntries(categories.map((c) => [c.id, c])) as Record<CategoryId, CategoryStatus>;
  const inWindow = (id: CategoryId) => cat[id].usableProviders.some((p) => overlaps(spanOf(evidence.find((e) => e.id === p)!), win));

  const questions: QuestionResult[] = QUESTIONS.map((q) => {
    const flat = q.needs.flat();
    const parts = q.needs.map((n) => {
      const ids = Array.isArray(n) ? n : [n];
      const ok = ids.filter((i) => cat[i].state === 'available'), live = ok.filter(inWindow);
      return { ids, state: live.length ? 'answerable' as const : ok.length ? 'out-of-window' as const : ids.some((i) => cat[i].state === 'unusable') ? 'unusable' as const : 'missing' as const };
    });
    const order = ['missing', 'unusable', 'out-of-window', 'answerable'] as const;
    const state = order.find((s) => parts.some((p) => p.state === s))!;
    const names = flat.map((i) => CATEGORY_BY_ID[i].label).join(' or ');
    const detail = state === 'answerable' ? `Answerable from ${names}.` : state === 'missing' ? `Needs ${names}; none was supplied.` : state === 'unusable' ? `${names} was supplied but every file is marked modified or compromised.` : `${names} has no records inside the incident window.`;
    return { id: q.id, question: q.question, state, needs: flat, detail };
  });

  const nameOf = (id: string) => evidence.find((e) => e.id === id)?.name ?? id;
  const spots: BlindSpot[] = [];
  const hasAudit = analysis.clusters.some((c) => c.missing.some((m) => m.real || m.code === 'audit-unavailable'));
  for (const d of CATEGORIES_DEF) {
    const c = cat[d.id]; if (c.state === 'available') continue;
    const affected: string[] = [];
    for (const cl of analysis.clusters) for (const x of cl.contradictions) if (d.rules.includes(x.rule)) affected.push(`${cl.subject}: ${x.title}`);
    if (d.rules.includes('audit-missing') && hasAudit) affected.push('Data activity with no audit-trail cross-check');
    const reasons = affected.length ? [`${affected.length} open finding${affected.length === 1 ? '' : 's'} could be resolved or ruled out with it`] : [];
    const hasData = analysis.clusters.some((cl) => cl.records.some((r) => r.claim === 'data_access' || r.claim === 'data_change'));
    if (!reasons.length && hasData) reasons.push('The case involves data access or change');
    spots.push({
      id: d.id, label: d.label, state: c.state === 'unusable' ? 'unusable' : 'missing', cannotEstablish: d.cannotEstablish, wouldHelp: d.wouldHelp, collect: d.collect, affectedFindings: [...new Set(affected)],
      impact: { level: affected.length ? 'high' : reasons.length ? 'medium' : 'low', reasons: reasons.length ? reasons : ['No open finding depends on it in this case'] },
    });
  }
  spots.sort((a, b) => ({ high: 0, medium: 1, low: 2 })[a.impact.level] - ({ high: 0, medium: 1, low: 2 })[b.impact.level]);

  const gaps: CoverageGap[] = [];
  if (win) for (const ev of evidence) {
    if (!isUsable(trust[ev.id]?.status ?? 'trusted')) continue;
    const s = spanOf(ev); if (!s) continue;
    if (s.a - win.start > 60_000) gaps.push({ evidenceId: ev.id, name: nameOf(ev.id), from: win.start, to: s.a });
    if (win.end - s.b > 60_000) gaps.push({ evidenceId: ev.id, name: nameOf(ev.id), from: s.b, to: win.end });
  }

  const answerable = questions.filter((q) => q.state === 'answerable').length;
  const usableEv = evidence.filter((e) => isUsable(trust[e.id]?.status ?? 'trusted'));
  const completeness: Completeness = {
    answerable, total: QUESTIONS.length, ratio: answerable / QUESTIONS.length,
    categoriesAvailable: categories.filter((c) => c.state === 'available').length, categoriesTotal: categories.length,
    verified: { n: usableEv.filter((e) => e.integrity === 'verified').length, total: evidence.length },
    parsed: { n: evidence.reduce((s, e) => s + e.parsedLines, 0), total: evidence.reduce((s, e) => s + e.lineCount, 0) },
    formula: `${answerable} answerable ÷ ${QUESTIONS.length} investigative questions`,
  };
  return { categories, questions, spots, gaps, completeness, window: win };
}
