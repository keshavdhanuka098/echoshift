/**
 * Forensic Truth Engine: orchestrator.
 *
 * One call turns the case's evidence plus the analyst's trust marks into a single report that feeds every panel:
 * temporal reconstruction, contamination graph, blind spots and the Truth Matrix. It re-uses the existing consistency
 * engine (analyze) and What-If engine (reconstruct), re-running both on the evidence that remains usable.
 */
import { analyze, type Analysis, type Cluster } from '../consistency';
import { reconstruct, type HId } from '../hypotheses';
import type { Assumptions, EvidenceItem } from '../types';
import { detectBlindSpots, CATEGORY_BY_ID, type BlindSpotReport } from './blindspots';
import { blastRadius, buildConclusions, independenceKey, propagate, type Conclusion, type Evaluation, type Propagation } from './dependency';
import { buildTemporal, type TemporalModel } from './temporal';
import { CATEGORIES, isUsable, resolveTrust, type Category, type TrustMap, type TrustState } from './types';

export * from './types';
export * from './temporal';
export * from './blindspots';
export * from './dependency';

export interface MatrixRow { conclusion: Conclusion; evaluation: Evaluation; impact: Propagation['impacts'][string]; limitations: string[] }
export interface ClusterRecalc {
  subject: string; before: { verdict: string; contradictions: number; leading?: string; maliciousProb: number };
  after: { verdict: string; contradictions: number; leading?: string; maliciousProb: number } | null;
}
export interface HypothesisImpact {
  subject: string; id: HId; title: string; scoreBefore: number; scoreAfter: number | null;
  supportBefore: number; supportAfter: number | null; lostSupport: { text: string; evidenceNames: string[] }[]; untestable: boolean;
}
export interface TruthReport {
  evidence: EvidenceItem[]; trust: Record<string, TrustState>; baseTrust: Record<string, TrustState>; excluded: string[];
  analysis: Analysis; analysisUsable: Analysis;
  temporal: TemporalModel; blind: BlindSpotReport;
  conclusions: Conclusion[]; propagation: Propagation;
  matrix: Record<Category, MatrixRow[]>; counts: Record<Category, number>; baselineCounts: Record<Category, number>;
  recalc: ClusterRecalc[]; hypotheses: HypothesisImpact[];
  radius: Record<string, { depends: number; wouldChange: number; wouldLoseSupport: number }>;
  analystMarks: number;
}

const leadOf = (c: Cluster, ev: EvidenceItem[], a: Assumptions) => {
  const w = reconstruct(ev, c, a);
  return { w, top: [...w.hypotheses].sort((x, y) => y.score - x.score)[0] };
};

export function buildTruthReport(evidence: EvidenceItem[], marks: TrustMap = {}, assumptions: Assumptions = {}): TruthReport {
  const trust = resolveTrust(evidence, marks), baseTrust = resolveTrust(evidence, {});
  const excluded = evidence.filter((e) => !isUsable(trust[e.id].status)).map((e) => e.id);
  const usable = evidence.filter((e) => !excluded.includes(e.id));
  const analysis = analyze(evidence, assumptions);
  const analysisUsable = excluded.length ? analyze(usable, assumptions) : analysis;
  const temporal = buildTemporal(evidence, analysis);
  const blind = detectBlindSpots(evidence, analysis, trust);
  const indep = independenceKey(evidence);
  const conclusions = buildConclusions(evidence, analysis, temporal);
  const propagation = propagate(conclusions, baseTrust, trust, indep);

  const matrix: Record<Category, MatrixRow[]> = { OBSERVED: [], CORROBORATED: [], CONTRADICTED: [], UNKNOWN: [] };
  const baselineCounts: Record<Category, number> = { OBSERVED: 0, CORROBORATED: 0, CONTRADICTED: 0, UNKNOWN: 0 };
  const nameOf = (id: string) => evidence.find((e) => e.id === id)?.name ?? id;
  for (const c of conclusions) {
    const evaluation = propagation.current[c.id];
    if (propagation.baseline[c.id].visible) baselineCounts[propagation.baseline[c.id].category]++;
    if (!evaluation.visible) continue;
    const limitations = [...c.limitations];
    if (c.forceUnknown) limitations.unshift(c.forceUnknown);
    for (const id of evaluation.unverifiedIds) limitations.push(`${nameOf(id)} is ${trust[id].status}${trust[id].origin === 'auto' ? ` (${trust[id].reason})` : ''}, so it cannot corroborate anything.`);
    for (const g of evaluation.lostS) if (g.evidenceIds.some((id) => !isUsable(trust[id].status))) limitations.push(`Support lost: ${g.label} relies on ${g.evidenceIds.filter((id) => !isUsable(trust[id].status)).map(nameOf).join(', ')}, marked ${g.evidenceIds.map((id) => trust[id].status).find((s) => !isUsable(s))}.`);
    for (const g of evaluation.lostC) if (g.evidenceIds.some((id) => !isUsable(trust[id].status))) limitations.push(`Challenge removed: ${g.label} relies on ${g.evidenceIds.filter((id) => !isUsable(trust[id].status)).map(nameOf).join(', ')}, marked ${g.evidenceIds.map((id) => trust[id].status).find((s) => !isUsable(s))}.`);
    if (evaluation.category === 'UNKNOWN' && !c.forceUnknown && evaluation.holdC.length) limitations.push(`Evidence that still argues against it: ${evaluation.holdC.map((g) => g.label).join('; ')}. That alone does not establish the opposite.`);
    for (const b of c.blockedBy) if (blind.categories.find((x) => x.id === b)?.state !== 'available' && c.kind !== 'blind-spot') limitations.push(`Not available: ${CATEGORY_BY_ID[b].label}. ${CATEGORY_BY_ID[b].cannotEstablish[0]}.`);
    matrix[evaluation.category].push({ conclusion: c, evaluation, impact: propagation.impacts[c.id], limitations });
  }
  const hot = new Set(blind.spots.filter((x) => x.impact.level === 'high').map((x) => `K-cov-${x.id}`));
  const rank = (r: MatrixRow) => r.conclusion.importance + (r.impact.effect === 'changed' ? 20 : 0) + (hot.has(r.conclusion.id) ? 4 : 0);
  for (const k of CATEGORIES) matrix[k].sort((a, b) => rank(b) - rank(a) || a.conclusion.ts - b.conclusion.ts);
  const counts = Object.fromEntries(CATEGORIES.map((k) => [k, matrix[k].length])) as Record<Category, number>;

  // Recalculate the existing engines on the evidence that remains usable, matched by subject -------------------------------
  const recalc: ClusterRecalc[] = [], hypotheses: HypothesisImpact[] = [];
  for (const c of analysis.clusters) {
    const after = analysisUsable.clusters.find((x) => x.subject === c.subject);
    const b = leadOf(c, evidence, assumptions), a = after ? leadOf(after, usable, assumptions) : null;
    recalc.push({
      subject: c.subject, before: { verdict: c.verdict.level, contradictions: c.contradictions.length, leading: b.top?.id, maliciousProb: c.maliciousProb },
      after: after ? { verdict: after.verdict.level, contradictions: after.contradictions.length, leading: a?.top?.id, maliciousProb: after.maliciousProb } : null,
    });
    if (b.w.nothingToExplain) continue;
    for (const h of b.w.hypotheses) {
      const ah = a?.w.hypotheses.find((x) => x.id === h.id);
      hypotheses.push({
        subject: c.subject, id: h.id, title: h.title, scoreBefore: h.score, scoreAfter: ah?.score ?? null, supportBefore: h.supporting.length, supportAfter: ah ? ah.supporting.length : null,
        lostSupport: h.supporting.filter((e) => e.evidenceIds.some((id) => excluded.includes(id))).map((e) => ({ text: e.text, evidenceNames: e.evidenceIds.filter((id) => excluded.includes(id)).map(nameOf) })), untestable: !after,
      });
    }
  }

  const radius = blastRadius(conclusions, trust, indep, evidence.map((e) => e.id));
  return {
    evidence, trust, baseTrust, excluded, analysis, analysisUsable, temporal, blind, conclusions, propagation, matrix, counts, baselineCounts, recalc, hypotheses, radius,
    analystMarks: Object.keys(marks).filter((id) => evidence.some((e) => e.id === id)).length,
  };
}
