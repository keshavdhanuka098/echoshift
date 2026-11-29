import type { Analysis } from './consistency';
import { fmtDateTime, fmtDelta, pct } from './format';
import { SOURCE_LABEL } from './sources';
import { buildTimeline, TL_META, type TLItem } from './timeline';
import type { Confirmation, EvidenceItem, Investigation } from './types';
import type { ReportDraft } from '../../store/workspace';

export interface RiskIndicator { label: string; value: string; level: 'low' | 'medium' | 'high'; note: string }
export interface Report {
  generatedAt: number; inv: Investigation; summary: string; evidence: EvidenceItem[]; analysis: Analysis; timeline: TLItem[];
  risk: RiskIndicator[]; overall: { level: 'Low' | 'Elevated' | 'High'; basis: string }; recommendations: string[]; confirmations: Confirmation[]; notes: string[];
}

export function buildReport(inv: Investigation, evidence: EvidenceItem[], analysis: Analysis, confirmations: Confirmation[], draft?: ReportDraft): Report {
  const c = analysis.clusters[0];
  const timeline = buildTimeline(evidence, analysis, confirmations);
  const mismatches = evidence.filter((e) => e.integrity === 'mismatch').length;
  const unverified = evidence.filter((e) => e.integrity === 'recorded').length;
  const conflicts = analysis.clusters.reduce((s, x) => s + x.contradictions.length, 0);
  const missingReal = analysis.clusters.reduce((s, x) => s + x.missing.filter((m) => m.real).length, 0);
  const coverage = analysis.clusters.reduce((s, x) => s + x.missing.filter((m) => !m.real).length, 0);

  let summary: string;
  if (!evidence.length) summary = `No evidence has been added to ${inv.id} yet, so no conclusions can be drawn.`;
  else if (!c) summary = `${evidence.length} evidence file${evidence.length > 1 ? 's were' : ' was'} analysed, but no activity appears in two or more independent sources, so cross-source consistency could not be tested.`;
  else {
    const top = c.hypotheses[0];
    summary = `${evidence.length} evidence files from ${new Set(evidence.map((e) => e.sourceKind)).size} source types were compared. The consistency engine found ${conflicts} contradiction${conflicts === 1 ? '' : 's'}${missingReal ? ` and ${missingReal} missing expected record${missingReal === 1 ? '' : 's'}` : ''}. ` +
      (c.verdict.level === 'consistent' ? 'The sources agree with each other; this does not by itself prove the records are authentic. '
        : `Assessment: ${c.verdict.headline.toLowerCase()}. The leading explanation is "${top.title.toLowerCase()}" at ${pct(top.prob)} (±${pct(c.halfWidth)}, heuristic), ${top.prob - c.hypotheses[1].prob < 0.15 ? 'but it is not clearly ahead of the alternatives. ' : 'ahead of the alternatives. '}`) +
      (confirmations.length ? `${confirmations.length} manipulation finding${confirmations.length > 1 ? 's have' : ' has'} been confirmed by an analyst. ` : 'No manipulation has been confirmed by an analyst. ') +
      'Automated findings are indicators for investigation, not conclusions.';
  }

  const level: RiskIndicator['level'] = conflicts ? (c?.contradictions.some((x) => x.severity === 'high') ? 'high' : 'medium') : 'low';
  const risk: RiskIndicator[] = [
    { label: 'Contradictions', value: String(conflicts), level, note: conflicts ? `Highest severity: ${c?.contradictions[0]?.severity ?? 'n/a'}` : 'None detected' },
    { label: 'Evidence integrity', value: mismatches ? `${mismatches} mismatch` : unverified ? `${unverified} unreferenced` : 'All verified', level: mismatches ? 'high' : unverified ? 'medium' : 'low', note: 'SHA-256 vs reference hashes' },
    { label: 'Missing records', value: String(missingReal), level: missingReal ? 'high' : 'low', note: coverage ? `${coverage} coverage gap(s) not counted` : 'Expected records present' },
    { label: 'Independent manipulation indicators', value: String(c?.corroboration ?? 0), level: (c?.corroboration ?? 0) >= 2 ? 'high' : (c?.corroboration ?? 0) === 1 ? 'medium' : 'low', note: '2+ required before elevated suspicion' },
    { label: 'Evidence completeness', value: pct(c?.completeness ?? 0), level: (c?.completeness ?? 0) >= 0.75 ? 'low' : 'medium', note: 'Source variety, verification and audit coverage' },
  ];
  const overall = confirmations.length || c?.verdict.level === 'suspicious'
    ? { level: 'High' as const, basis: confirmations.length ? 'Analyst-confirmed manipulation finding(s)' : 'Multiple independent manipulation indicators (unconfirmed)' }
    : c?.verdict.level === 'inconsistent' ? { level: 'Elevated' as const, basis: 'Unresolved inconsistency; cause undetermined' }
      : { level: 'Low' as const, basis: evidence.length ? 'No discrepancies found in the evidence supplied' : 'No evidence supplied' };

  const recs: string[] = [];
  if (mismatches) recs.push('Treat files with hash mismatches as untrusted; obtain the original from the source system and re-verify before relying on them.');
  if (c && c.verdict.level !== 'consistent') c.hypotheses.slice(0, 2).forEach((h) => h.tests.forEach((t) => recs.push(`${t} (tests: ${h.title.toLowerCase()}).`)));
  if (coverage) recs.push('Collect the audit-trail source for this period so data activity can be cross-checked.');
  if (unverified) recs.push('Obtain reference hashes (e.g. from the SIEM or system owner) for unreferenced files to establish provenance.');
  recs.push('Preserve original evidence and record chain of custody before any remediation.');
  if (!confirmations.length && c?.verdict.level !== 'consistent') recs.push('Do not describe this as a confirmed attack until independent corroboration is obtained and recorded as a finding.');

  return { generatedAt: Date.now(), inv, summary: draft?.summary ?? summary, evidence, analysis, timeline, risk, overall, recommendations: [...recs, ...(draft?.recommendations ?? [])], confirmations, notes: draft?.notes ?? [] };
}
export const autoSummary = (r: Report) => buildReport(r.inv, r.evidence, r.analysis, r.confirmations).summary;

export function reportMarkdown(r: Report): string {
  const L: string[] = [];
  L.push(`# ECHOSHIFT Investigation Report: ${r.inv.id}`, `**${r.inv.title}**`, '', `Severity: ${r.inv.severity} · Status: ${r.inv.status} · Owner: ${r.inv.owner} · Generated: ${fmtDateTime(r.generatedAt)}`);
  if (r.inv.isDemo) L.push('', '> Demo data: simulated case for demonstration only.');
  L.push('', '## Executive summary', r.summary, '', `Overall risk: **${r.overall.level}** (${r.overall.basis})`);
  L.push('', '## Evidence sources', '| File | Source | SHA-256 | Integrity | Events |', '|---|---|---|---|---|');
  r.evidence.forEach((e) => L.push(`| ${e.name} | ${e.sourceName} | \`${e.sha256.slice(0, 16)}…\` | ${e.integrity} | ${e.parsedLines} |`));
  L.push('', '## Contradictions');
  const cons = r.analysis.clusters.flatMap((c) => c.contradictions);
  if (!cons.length) L.push('None detected.');
  cons.forEach((x) => L.push(`- **[${x.severity.toUpperCase()}] ${x.title}**: ${x.a.sourceName} "${x.a.label}" vs ${x.b.sourceName} "${x.b.label}" (Δ ${fmtDelta(x.deltaMs)}). ${x.explanation}`));
  r.analysis.clusters.forEach((c) => {
    L.push('', `### Possible explanations (${c.subject}; heuristic, not calibrated probabilities)`);
    c.hypotheses.forEach((h) => L.push(`- ${h.title}: ${pct(h.prob)}`));
    L.push(`Band ±${pct(c.halfWidth)}; evidence completeness ${pct(c.completeness)}.`);
  });
  L.push('', '## Investigation timeline');
  r.timeline.forEach((t) => L.push(`- ${fmtDateTime(t.ts, 'utc', true)} [${TL_META[t.type].label}] ${t.lane}: ${t.title}`));
  L.push('', '## Risk indicators');
  r.risk.forEach((k) => L.push(`- ${k.label}: ${k.value} (${k.level}). ${k.note}`));
  L.push('', '## Recommendations');
  r.recommendations.forEach((x, i) => L.push(`${i + 1}. ${x}`));
  if (r.notes.length) { L.push('', '## Analyst notes'); r.notes.forEach((n) => L.push(`- ${n}`)); }
  L.push('', `_Source labels: ${[...new Set(r.evidence.map((e) => SOURCE_LABEL[e.sourceKind]))].join(', ')}_`);
  return L.join('\n');
}
