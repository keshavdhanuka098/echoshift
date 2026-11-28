/**
 * One structured report model rendered three ways (on-screen sheet, Markdown, real PDF), so they never drift apart.
 */
import { fmtDateTime, fmtDelta, fmtBytes, pct } from './format';
import { HYP_ORDER, SCORE_DISCLOSURE, isUndecided, leading, type WhatIf } from './hypotheses';
import { HASH_LIMITS } from './evidenceDna';
import { buildTimeline, TL_META } from './timeline';
import type { Report } from './report';
import type { Reversal } from './reversal';
import { SOURCE_LABEL } from './sources';

export type Block =
  | { t: 'p'; text: string } | { t: 'h3'; text: string } | { t: 'ul'; items: string[] } | { t: 'ol'; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][]; widths?: number[]; mono?: number[] }
  | { t: 'kv'; rows: [string, string][] } | { t: 'note'; tone: 'info' | 'warn'; text: string };
export interface Section { id: string; title: string; blocks: Block[] }
export interface ReportDoc { title: string; subtitle: string; banner?: string; meta: [string, string][]; sections: Section[]; footer: string }

export interface DocInput {
  report: Report; whatIf: WhatIf | null; reversal: Reversal | null; manifest: string; tz: 'utc' | 'local';
  working?: { id: string; note: string; at: number };
}

const INT_LABEL = { verified: 'Matches reference', recorded: 'Hash recorded, no reference', mismatch: 'MISMATCH with reference' } as const;

export function buildReportDoc(inp: DocInput): ReportDoc {
  const { report: r, whatIf: w, reversal: rev, manifest, tz, working } = inp;
  const { inv, evidence: ev, analysis: a, confirmations: cfs } = r;
  const c = a.clusters[0];
  const cons = a.clusters.flatMap((x) => x.contradictions);
  const missing = a.clusters.flatMap((x) => x.missing);
  const T = (ms: number, withMs = false) => fmtDateTime(ms, tz, withMs);
  const lead = w && !w.nothingToExplain ? leading(w) : null;
  const S: Section[] = [];

  // 1 executive summary
  const ex: Block[] = [{ t: 'p', text: r.summary }, { t: 'p', text: `Overall risk: ${r.overall.level} (${r.overall.basis}).` }];
  if (lead && w) ex.push({ t: 'p', text: isUndecided(w)
    ? `The evidence does not yet separate the competing explanations. "${lead.title}" currently ranks first by simulated score (${pct(lead.score)}), but the margin over the runner-up is small.`
    : `Of the four explanations tested, "${lead.title}" ranks first by simulated score (${pct(lead.score)}). This is a ranking, not a probability.` });
  if (working) ex.push({ t: 'note', tone: 'info', text: `Analyst working hypothesis: ${working.id}. ${working.note || 'No rationale recorded.'}` });
  S.push({ id: 'summary', title: 'Executive summary', blocks: ex });

  // 2 incident overview
  const span = ev.flatMap((e) => e.events.map((x) => x.ts));
  S.push({ id: 'overview', title: 'Incident overview', blocks: [
    { t: 'kv', rows: [['Investigation', `${inv.id}: ${inv.title}`], ['Severity / status', `${inv.severity} / ${inv.status.replace('_', ' ')}`], ['Owner', inv.owner], ['Evidence span', span.length ? `${T(Math.min(...span))} to ${T(Math.max(...span))}` : 'no events'],
      ['Subject of analysis', c ? c.subject : 'none'], ['Sources compared', String(new Set(ev.map((e) => e.sourceKind)).size)], ['Activity clusters', String(a.clusters.length)]] },
    { t: 'p', text: inv.description || 'No description recorded.' },
  ] });

  // 3 evidence inventory
  S.push({ id: 'inventory', title: 'Evidence inventory', blocks: [
    { t: 'table', head: ['ID', 'File', 'Source', 'SHA-256', 'Size', 'Events'], widths: [16, 22, 22, 24, 8, 8], mono: [0, 3],
      rows: ev.map((e) => [e.id, e.name, SOURCE_LABEL[e.sourceKind], e.sha256.slice(0, 18) + '…', fmtBytes(e.size), String(e.parsedLines)]) },
    { t: 'kv', rows: [['Evidence manifest hash', manifest]] },
    { t: 'note', tone: 'info', text: 'The manifest hash is SHA-256 over the sorted list of "file name, file hash" lines. It changes if any file is added, removed or altered, so it fixes the evidence set the report was built from.' },
  ] });

  // 4 integrity verification
  const bad = ev.filter((e) => e.integrity === 'mismatch'), none = ev.filter((e) => e.integrity === 'recorded');
  S.push({ id: 'integrity', title: 'Integrity verification', blocks: [
    { t: 'table', head: ['File', 'Status', 'Reference hash', 'Last checked'], widths: [28, 28, 24, 20],
      rows: ev.map((e) => [e.name, INT_LABEL[e.integrity], e.referenceSha256 ? e.referenceSha256.slice(0, 16) + '…' : 'none supplied', e.verifiedAt ? T(e.verifiedAt) : 'at ingestion']) },
    { t: 'p', text: `${ev.length - bad.length - none.length} of ${ev.length} files match a reference hash, ${none.length} have no reference, ${bad.length} fail.${bad.length ? ` Treat ${bad.map((e) => e.name).join(', ')} as untrusted until the original is re-obtained.` : ''}` },
    { t: 'note', tone: 'warn', text: HASH_LIMITS },
  ] });

  // 5 inconsistencies
  const inc: Block[] = [];
  if (!cons.length && !missing.length) inc.push({ t: 'p', text: 'No contradictions or missing expected records were detected among the sources compared. This does not prove the records are authentic, only that they agree.' });
  if (cons.length) inc.push({ t: 'table', head: ['Severity', 'Finding', 'Source A', 'Source B', 'Gap'], widths: [11, 27, 24, 24, 10],
    rows: cons.map((x) => [x.severity, x.title, `${x.a.sourceName}: ${x.a.label}`, `${x.b.sourceName}: ${x.b.label}`, fmtDelta(x.deltaMs)]) });
  if (missing.length) { inc.push({ t: 'h3', text: 'Missing or unverifiable evidence' }); inc.push({ t: 'ul', items: missing.map((m) => `${m.title}. ${m.detail}`) }); }
  const anomalies = ev.flatMap((e) => e.anomalies.map((x) => `${e.name}: ${x}`));
  if (anomalies.length) { inc.push({ t: 'h3', text: 'Log anomalies' }); inc.push({ t: 'ul', items: anomalies }); }
  S.push({ id: 'inconsistencies', title: 'Detected inconsistencies', blocks: inc });

  // 6 hypothesis comparison
  const hy: Block[] = [];
  if (!w || w.nothingToExplain) hy.push({ t: 'p', text: 'There is no discrepancy to explain, so no competing explanations were tested.' });
  else {
    hy.push({ t: 'p', text: `Premise: ${w.premise}` });
    hy.push({ t: 'note', tone: 'warn', text: `${SCORE_DISCLOSURE.short} ${SCORE_DISCLOSURE.long}` });
    hy.push({ t: 'table', head: ['', 'Explanation', 'Simulated score', 'Supports', 'Contradicts', 'Missing', 'Checkable'], widths: [6, 36, 12, 10, 12, 8, 12],
      rows: HYP_ORDER.map((id) => { const h = w.hypotheses.find((x) => x.id === id)!; return [id, h.title, pct(h.score), String(h.supporting.length), String(h.contradicting.length), String(h.missing.length), pct(h.coverage)]; }) });
    for (const h of [...w.hypotheses].sort((x, y) => y.score - x.score)) {
      hy.push({ t: 'h3', text: `${h.id}. ${h.title} (${pct(h.score)}, simulated)` });
      hy.push({ t: 'p', text: h.summary });
      hy.push({ t: 'ul', items: [
        ...h.supporting.map((e) => `Supports: ${e.text}. ${e.note}`), ...h.contradicting.map((e) => `Contradicts: ${e.text}. ${e.note}`),
        ...h.missing.map((e) => `Missing: ${e.text}${e.collect ? ` (collect: ${e.collect})` : ''}`)] });
      hy.push({ t: 'p', text: `Alternative explanations to keep open: ${h.alternatives.join('; ')}.` });
    }
  }
  S.push({ id: 'hypotheses', title: 'Hypothesis comparison', blocks: hy });

  // 7 reconstruction
  const tl = buildTimeline(ev, a, cfs).filter((t) => t.flagged || t.type !== 'observed');
  const rc: Block[] = [{ t: 'p', text: 'Entries are labelled Observed (recorded in a source log), Inferred (derived by the engine, not directly logged), Missing (expected but absent) or Confirmed manipulation (recorded by an analyst with a rationale and at least two evidence files).' }];
  rc.push({ t: 'table', head: ['Time', 'Type', 'Lane', 'Event'], widths: [20, 18, 22, 40], rows: tl.slice(0, 40).map((t) => [T(t.ts, true).replace(' UTC', ''), TL_META[t.type].label, t.lane, t.title]) });
  if (tl.length > 40) rc.push({ t: 'p', text: `${tl.length - 40} more flagged entries are omitted. See the JSON export for the full timeline.` });
  if (rev) {
    const an = rev.steps.find((s) => s.direction === 'anchor');
    rc.push({ t: 'h3', text: 'Reverse trace from the selected incident' });
    rc.push({ t: 'kv', rows: [
      ['Starting event', an ? `${an.title} (${an.evidenceName}, line ${an.line}) at ${T(an.ts, true)}` : 'n/a'],
      ['First suspicious event', rev.firstSuspicious ? `${rev.firstSuspicious.title} at ${T(rev.firstSuspicious.ts, true)}` : 'none flagged'],
      ['Candidate entry point (inferred)', rev.entryPoint ? `${rev.entryPoint.step.title} at ${T(rev.entryPoint.step.ts, true)}. ${rev.entryPoint.reasons[0]}` : 'not determinable'],
      ['Related users', rev.users.join(', ') || 'none'], ['Related devices', rev.devices.join(', ') || 'none'], ['Affected services', rev.services.map((s) => s.host).join(', ') || 'none']] });
  }
  if (cfs.length) { rc.push({ t: 'h3', text: 'Analyst-confirmed findings' }); rc.push({ t: 'ul', items: cfs.map((x) => `${x.title}: ${x.note} (${x.by}; ${x.evidenceIds.length} evidence files)`) }); }
  S.push({ id: 'reconstruction', title: 'Incident reconstruction', blocks: rc });

  // 8 confidence & uncertainty
  const cu: Block[] = [{ t: 'table', head: ['Indicator', 'Value', 'Level', 'Note'], widths: [28, 18, 12, 42], rows: r.risk.map((k) => [k.label, k.value, k.level, k.note]) }];
  const unknowns = w && !w.nothingToExplain ? [...new Map(w.hypotheses.flatMap((h) => h.missing).map((m) => [m.probe, m])).values()] : [];
  cu.push({ t: 'p', text: c ? `Evidence completeness for the leading cluster is ${pct(c.completeness)}. Automated source-reliability weights and scores are heuristic.` : 'There is not enough cross-source activity to estimate completeness.' });
  if (unknowns.length) { cu.push({ t: 'h3', text: 'Known unknowns' }); cu.push({ t: 'ul', items: unknowns.map((m) => `${m.text}${m.collect ? `. Needed: ${m.collect}` : ''}`) }); }
  cu.push({ t: 'note', tone: 'warn', text: 'Automated findings are indicators for investigation, not conclusions. Nothing in this report is a confirmed attack unless listed under Analyst-confirmed findings.' });
  S.push({ id: 'confidence', title: 'Confidence and uncertainty', blocks: cu });

  // 9 next steps
  const steps = [...r.recommendations];
  if (w && !w.nothingToExplain) lead && lead.nextTests.forEach((t) => steps.push(`${t} (tests: ${lead.title.toLowerCase()}).`));
  const uniq = [...new Set(steps)];
  const nx: Block[] = [{ t: 'ol', items: uniq }];
  if (r.notes.length) { nx.push({ t: 'h3', text: 'Analyst notes' }); nx.push({ t: 'ul', items: r.notes }); }
  S.push({ id: 'next', title: 'Recommended investigation steps', blocks: nx });

  return {
    title: inv.title, subtitle: `${inv.id} · Generated ${T(r.generatedAt)}`,
    banner: inv.isDemo ? 'DEMO DATA: simulated case for demonstration only' : undefined,
    meta: [['Investigation', inv.id], ['Severity', inv.severity], ['Status', inv.status.replace('_', ' ')], ['Owner', inv.owner]],
    sections: S, footer: 'ECHOSHIFT · Automated findings are indicators for investigation, not conclusions. Scores are simulated and not calibrated.',
  };
}

/* ---------------- renderers ---------------- */
const esc = (s: string) => s.replace(/\|/g, '\\|');
export function docMarkdown(d: ReportDoc): string {
  const L: string[] = [`# ECHOSHIFT forensic report: ${d.title}`, d.subtitle, ''];
  if (d.banner) L.push(`> ${d.banner}`, '');
  d.sections.forEach((s, i) => {
    L.push(`## ${i + 1}. ${s.title}`, '');
    for (const b of s.blocks) {
      if (b.t === 'p') L.push(b.text, '');
      else if (b.t === 'h3') L.push(`### ${b.text}`, '');
      else if (b.t === 'ul') L.push(...b.items.map((x) => `- ${x}`), '');
      else if (b.t === 'ol') L.push(...b.items.map((x, k) => `${k + 1}. ${x}`), '');
      else if (b.t === 'note') L.push(`> ${b.tone === 'warn' ? 'Note: ' : ''}${b.text}`, '');
      else if (b.t === 'kv') L.push(...b.rows.map(([k, v]) => `- **${k}:** ${v}`), '');
      else L.push(`| ${b.head.map(esc).join(' | ')} |`, `|${b.head.map(() => '---').join('|')}|`, ...b.rows.map((r) => `| ${r.map(esc).join(' | ')} |`), '');
    }
  });
  L.push(`_${d.footer}_`);
  return L.join('\n');
}

/** Real PDF (jsPDF, loaded on demand). Returns a Blob. */
export async function docPdf(d: ReportDoc): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, M = 16, CW = W - M * 2, BOTTOM = 280;
  let y = M;
  const ink = [15, 23, 42] as const, grey = [100, 116, 139] as const;
  const setC = (c: readonly number[]) => pdf.setTextColor(c[0], c[1], c[2]);
  const need = (h: number) => { if (y + h > BOTTOM) { pdf.addPage(); y = M; } };
  const text = (s: string, size: number, o: { bold?: boolean; color?: readonly number[]; mono?: boolean; x?: number; w?: number; lh?: number } = {}) => {
    pdf.setFont(o.mono ? 'courier' : 'helvetica', o.bold ? 'bold' : 'normal'); pdf.setFontSize(size); setC(o.color ?? ink);
    const lines = pdf.splitTextToSize(s, o.w ?? CW) as string[]; const lh = o.lh ?? size * 0.45;
    for (const ln of lines) { need(lh); pdf.text(ln, o.x ?? M, y + lh * 0.8); y += lh; }
    return lines.length;
  };
  text('ECHOSHIFT · DIGITAL FORENSIC REPORT', 8, { color: grey, bold: true }); y += 1;
  text(d.title, 18, { bold: true, lh: 8 }); text(d.subtitle, 9, { color: grey }); y += 1;
  if (d.banner) { pdf.setFillColor(254, 243, 199); need(8); pdf.rect(M, y, CW, 7, 'F'); text(d.banner, 8.5, { bold: true, color: [146, 64, 14], x: M + 2, lh: 7 }); y += 1; }
  pdf.setDrawColor(15, 23, 42); pdf.setLineWidth(0.5); pdf.line(M, y + 1, W - M, y + 1); y += 5;

  d.sections.forEach((s, i) => {
    need(16); y += 3; text(`${i + 1}. ${s.title}`, 13, { bold: true, lh: 6 }); y += 1;
    for (const b of s.blocks) {
      if (b.t === 'p') { text(b.text, 9.5, { lh: 4.6 }); y += 1.5; }
      else if (b.t === 'h3') { need(10); y += 1; text(b.text, 10.5, { bold: true, lh: 5 }); }
      else if (b.t === 'ul' || b.t === 'ol') { b.items.forEach((it, k) => { const mark = b.t === 'ol' ? `${k + 1}.` : '•'; need(5); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); setC(ink); pdf.text(mark, M + 1, y + 3.6); text(it, 9.5, { x: M + 7, w: CW - 7, lh: 4.6 }); y += 0.6; }); y += 1; }
      else if (b.t === 'note') {
        const fill = b.tone === 'warn' ? [254, 249, 231] : [241, 245, 249];
        pdf.setFontSize(9); const n = (pdf.splitTextToSize(b.text, CW - 6) as string[]).length; const h = n * 4.2 + 4; need(h);
        pdf.setFillColor(fill[0], fill[1], fill[2]); pdf.rect(M, y, CW, h, 'F'); pdf.setFillColor(b.tone === 'warn' ? 217 : 100, b.tone === 'warn' ? 119 : 116, b.tone === 'warn' ? 6 : 139); pdf.rect(M, y, 1, h, 'F');
        y += 2; text(b.text, 9, { x: M + 4, w: CW - 6, lh: 4.2, color: [51, 65, 85] }); y += 3;
      } else if (b.t === 'kv') {
        for (const [k, v] of b.rows) { const before = y; need(5); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); setC(grey); pdf.text(k, M, y + 3.6); void before;
          const mono = /hash/i.test(k); text(v, mono ? 8 : 9.5, { x: M + 48, w: CW - 48, lh: 4.5, mono }); y += 0.8; } y += 1;
      } else {
        const tw = b.widths ?? b.head.map(() => 100 / b.head.length); const sum = tw.reduce((p, q) => p + q, 0); const cw = tw.map((x) => (x / sum) * CW);
        const row = (cells: string[], head: boolean) => {
          pdf.setFontSize(head ? 7.5 : 8); pdf.setFont('helvetica', head ? 'bold' : 'normal');
          const wrapped = cells.map((cell, ci) => { pdf.setFont(b.mono?.includes(ci) && !head ? 'courier' : 'helvetica', head ? 'bold' : 'normal'); return pdf.splitTextToSize(cell, cw[ci] - 2) as string[]; });
          const n = Math.max(...wrapped.map((x) => x.length)); const h = n * 3.7 + 2; need(h);
          if (head) { pdf.setFillColor(241, 245, 249); pdf.rect(M, y, CW, h, 'F'); }
          let x = M;
          wrapped.forEach((ls, ci) => { pdf.setFont(b.mono?.includes(ci) && !head ? 'courier' : 'helvetica', head ? 'bold' : 'normal'); setC(head ? grey : ink); ls.forEach((ln, li) => pdf.text(ln, x + 1, y + 3.4 + li * 3.7)); x += cw[ci]; });
          pdf.setDrawColor(226, 232, 240); pdf.setLineWidth(0.15); pdf.line(M, y + h, W - M, y + h); y += h;
        };
        need(22); row(b.head, true); b.rows.forEach((r) => row(r, false)); y += 3;
      }
    }
  });
  const n = pdf.getNumberOfPages();
  for (let p = 1; p <= n; p++) { pdf.setPage(p); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); setC(grey); pdf.text(d.footer, M, 290, { maxWidth: CW - 20 }); pdf.text(`Page ${p} of ${n}`, W - M, 290, { align: 'right' }); }
  return pdf.output('blob');
}
