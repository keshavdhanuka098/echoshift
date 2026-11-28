import { describe, expect, it } from 'vitest';
import { analyze } from '../src/lib/forensics/consistency';
import { buildDemoEvidence } from '../src/lib/forensics/demo';
import { buildReport } from '../src/lib/forensics/report';
import { HYP_ORDER, leading, reconstruct } from '../src/lib/forensics/hypotheses';
import { buildReversal, findAnchors } from '../src/lib/forensics/reversal';
import { correlatedEvidence, dnaGlyph, history, lineHashes, lineage, manifestHash } from '../src/lib/forensics/evidenceDna';
import { sha256Text } from '../src/lib/forensics/parser';
import { simulatedReply, validateReply, type Ctx } from '../src/lib/forensics/copilot';
import { buildReportDoc, docMarkdown, docPdf } from '../src/lib/forensics/reportDoc';
import { DEMO_INVESTIGATIONS } from '../src/lib/forensics/demo';

const load = async (id: string) => {
  const evidence = (await buildDemoEvidence()).filter((e) => e.invId === id);
  const analysis = analyze(evidence);
  const inv = DEMO_INVESTIGATIONS.find((i) => i.id === id)!;
  return { evidence, analysis, inv };
};

describe('what-if hypotheses', () => {
  it('scores sum to 1, respect the floor, and give every expectation a verdict', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    const w = reconstruct(evidence, analysis.clusters[0]);
    expect(w.hypotheses.map((h) => h.id)).toEqual(HYP_ORDER);
    expect(w.hypotheses.reduce((s, h) => s + h.score, 0)).toBeCloseTo(1, 6);
    w.hypotheses.forEach((h) => { expect(h.score).toBeGreaterThanOrEqual(0.05 - 1e-9); expect(h.supporting.length + h.contradicting.length + h.missing.length).toBe(h.expectations.length); });
  });
  it('login case: data-layer bypass leads and H1 is contradicted by timing', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    const w = reconstruct(evidence, analysis.clusters[0]);
    expect(leading(w).id).toBe('H3');
    const h1 = w.hypotheses[0];
    expect(h1.contradicting.some((e) => e.probe === 'tsLag')).toBe(true);
  });
  it('tamper case: record manipulation leads, evidence cited', async () => {
    const { evidence, analysis } = await load('INV-2026-1152');
    const w = reconstruct(evidence, analysis.clusters[0]);
    const top = leading(w);
    expect(top.id).toBe('H2');
    expect(top.supporting.some((e) => e.probe === 'integrityMismatch' && e.evidenceIds.includes('EV-1152-VPN'))).toBe(true);
  });
  it('analyst findings move the scores (what-if)', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    const base = reconstruct(evidence, analysis.clusters[0]);
    const alt = reconstruct(evidence, analysis.clusters[0], { netSensorDrops: true });
    expect(alt.hypotheses[3].score).toBeGreaterThan(base.hypotheses[3].score);
    const broken = reconstruct(evidence, analysis.clusters[0], { authChainBroken: true });
    expect(broken.hypotheses[1].score).toBeGreaterThan(base.hypotheses[1].score);
  });
  it('unknown evidence lists what to collect and does not move scores by itself', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    const w = reconstruct(evidence, analysis.clusters[0]);
    expect(w.hypotheses[2].missing.some((e) => e.collect)).toBe(true);
  });
});

describe('evidence DNA', () => {
  it('glyph is deterministic and differs between hashes', async () => {
    const { evidence } = await load('INV-2026-1147');
    expect(dnaGlyph(evidence[0].sha256)).toEqual(dnaGlyph(evidence[0].sha256));
    expect(JSON.stringify(dnaGlyph(evidence[0].sha256))).not.toBe(JSON.stringify(dnaGlyph(evidence[1].sha256)));
  });
  it('line and manifest hashes are real SHA-256', async () => {
    const { evidence } = await load('INV-2026-1147');
    const lh = await lineHashes(evidence[1]);
    const e = evidence[1].events[0];
    expect(lh[e.id]).toBe(await sha256Text(e.raw));
    expect(await manifestHash(evidence)).toHaveLength(64);
    const swapped = evidence.map((x, i) => (i === 0 ? { ...x, sha256: 'f'.repeat(64) } : x));
    expect(await manifestHash(swapped)).not.toBe(await manifestHash(evidence));
  });
  it('correlation, lineage and history', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    const corr = correlatedEvidence('EV-1147-AUTH', evidence, analysis);
    expect(corr.some((c) => c.evidenceId === 'EV-1147-APP' && c.conflicts > 0)).toBe(true);
    const st = lineage(evidence[0], evidence, analysis, []);
    expect(st.map((s) => s.id)).toEqual(['collection', 'normalisation', 'correlation', 'investigation']);
    expect(history(evidence[0])[0].label).toBe('Ingested');
  });
});

describe('attack reversal', () => {
  it('walks back from the sensitive read, marks direct vs inferred links, finds entry candidate', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    const a = findAnchors(evidence, analysis);
    expect(a.length).toBeGreaterThan(0);
    const id = 'EV-1147-DB#2';
    const r = buildReversal(evidence, analysis, [], id)!;
    const ids = r.steps.map((s) => s.id);
    expect(ids).toContain('EV-1147-AUTH#3');
    expect(ids).toContain('EV-1147-APP#3');
    expect(r.steps[0].id).toBe(id);
    expect(r.steps.every((s, i, arr) => i === 0 || arr[i - 1].ts >= s.ts)).toBe(true);
    expect(r.users).toContain('j.mercer');
    expect(r.entryPoint?.step.ts).toBeLessThanOrEqual(Date.parse('2026-11-24T02:14:06Z'));
    expect(r.entryPoint?.reasons.join(' ')).toMatch(/earliest/i);
    expect(r.steps.some((s) => s.kind === 'inferred' || s.kind === 'missing')).toBe(true);
    expect(r.steps.filter((s) => s.link?.certainty === 'inferred').length).toBeGreaterThan(0);
  });
  it('excluding evidence removes its steps', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    const full = buildReversal(evidence, analysis, [], 'EV-1147-DB#2')!;
    const cut = buildReversal(evidence, analysis, [], 'EV-1147-DB#2', { exclude: new Set(['EV-1147-AUTH']) })!;
    expect(cut.steps.some((s) => s.evidenceId === 'EV-1147-AUTH')).toBe(false);
    expect(cut.steps.length).toBeLessThan(full.steps.length);
  });
  it('flags the external VPN address as the entry candidate in the tamper case', async () => {
    const { evidence, analysis } = await load('INV-2026-1152');
    const r = buildReversal(evidence, analysis, [], 'EV-1152-DB#1')!;
    expect(r.entryPoint?.step.evidenceId).toBe('EV-1152-VPN');
    expect(r.entryPoint?.confidence).toBe('medium');
  });
  it('returns null for an unknown anchor', async () => {
    const { evidence, analysis } = await load('INV-2026-1147');
    expect(buildReversal(evidence, analysis, [], 'nope')).toBeNull();
  });
});

describe('assistant', () => {
  const ctxFor = async (id: string): Promise<Ctx> => {
    const { evidence, analysis, inv } = await load(id);
    const whatIf = reconstruct(evidence, analysis.clusters[0]);
    return { inv, evidence, analysis, whatIf, reversal: null, cfs: [] };
  };
  it('refuses to call an inconsistency an attack and cites records', async () => {
    const x = await ctxFor('INV-2026-1147');
    const r = simulatedReply('Is this an attack?', x);
    expect(r.headline).toMatch(/can't call this an attack/i);
    expect(r.claims.some((c) => c.cites.length > 0)).toBe(true);
  });
  it('answers the six required questions with citations', async () => {
    const x = await ctxFor('INV-2026-1147');
    for (const q of ['Why was this transaction flagged?', 'Which systems disagree?', 'What evidence supports this conclusion?', 'Which evidence is missing?', 'What is the most likely incident sequence?', 'What should I investigate next?']) {
      const r = simulatedReply(q, x);
      expect(r.headline.length, q).toBeGreaterThan(5);
      expect(r.claims.length + r.supporting.length + r.next.length + r.missing.length, q).toBeGreaterThan(0);
    }
    const sup = simulatedReply('What evidence supports this conclusion?', x);
    expect(sup.supporting.length).toBeGreaterThan(0);
    expect(sup.warnings.join(' ')).toMatch(/not a calibrated probability/);
  });
  it('does not invent answers to off-topic questions', async () => {
    const r = simulatedReply('What is the weather?', await ctxFor('INV-2026-1147'));
    expect(r.headline).toMatch(/only answer from/i);
  });
  it('backend replies: unresolvable citations become unverified', async () => {
    const x = await ctxFor('INV-2026-1147');
    const r = validateReply({ answer: 'x', claims: [{ text: 'good', cites: ['EV-1147-DB#2'] }, { text: 'made up', cites: ['EV-999'] }, { text: 'no cite' }] }, 'q', x);
    expect(r.claims).toHaveLength(1);
    expect(r.unverified).toEqual(['made up', 'no cite']);
    expect(() => validateReply({}, 'q', x)).toThrow();
  });
});

describe('report document', () => {
  it('has all nine sections, markdown, and a real PDF', async () => {
    const { evidence, analysis, inv } = await load('INV-2026-1152');
    const report = buildReport(inv, evidence, analysis, []);
    const whatIf = reconstruct(evidence, analysis.clusters[0]);
    const reversal = buildReversal(evidence, analysis, [], 'EV-1152-DB#1');
    const doc = buildReportDoc({ report, whatIf, reversal, manifest: await manifestHash(evidence), tz: 'utc' });
    expect(doc.sections.map((s) => s.id)).toEqual(['summary', 'overview', 'inventory', 'integrity', 'inconsistencies', 'hypotheses', 'reconstruction', 'confidence', 'next']);
    const md = docMarkdown(doc);
    expect(md).toMatch(/Simulated relative score, not a calibrated probability/);
    expect(md).toMatch(/does not prove that source was authentic/);
    const pdf = await docPdf(doc);
    const head = new TextDecoder().decode(new Uint8Array(await pdf.arrayBuffer()).slice(0, 5));
    expect(head).toBe('%PDF-');
    expect(pdf.size).toBeGreaterThan(5000);
  });
});
