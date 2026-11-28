import { Download, FileJson, FileText, Plus, Printer, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Btn, Input, PageHeader, Panel, Skeleton, Textarea } from '../components/dash/kit';
import { InfoNote } from '../components/dash/forensic';
import { manifestHash } from '../lib/forensics/evidenceDna';
import { download } from '../lib/forensics/format';
import { reconstruct } from '../lib/forensics/hypotheses';
import { autoSummary, buildReport } from '../lib/forensics/report';
import { buildReportDoc, docMarkdown, docPdf, type Block, type ReportDoc } from '../lib/forensics/reportDoc';
import { buildReversal, findAnchors } from '../lib/forensics/reversal';
import type { WRoute } from '../hooks/useWorkspaceRoute';
import { patchReport, toast } from '../store/workspace';
import { NoCase, NoEvidence, useCase } from './common';

export default function Reports({ route }: { route: WRoute }) {
  void route;
  const { s, inv, ev, analysis, cfs } = useCase();
  const [rec, setRec] = useState('');
  const [summary, setSummary] = useState<string | null>(null);
  const [manifest, setManifest] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  useEffect(() => { let on = true; setManifest(null); void manifestHash(ev).then((h) => on && setManifest(h)); return () => { on = false; }; }, [ev]);
  const draft = inv ? s.reports[inv.id] : undefined;
  const A = inv ? s.assumptions[inv.id] : undefined;
  const report = useMemo(() => (inv ? buildReport(inv, ev, analysis, cfs, draft) : null), [inv, ev, analysis, cfs, draft]);
  const doc = useMemo<ReportDoc | null>(() => {
    if (!report || manifest === null) return null;
    const c = analysis.clusters[0];
    const whatIf = c ? reconstruct(ev, c, A ?? {}) : null;
    const a = findAnchors(ev, analysis)[0];
    const reversal = a ? buildReversal(ev, analysis, cfs, a.id) : null;
    return buildReportDoc({ report, whatIf, reversal, manifest, tz: s.settings.tz, working: draft?.workingHypothesis });
  }, [report, manifest, analysis, ev, cfs, A, s.settings.tz, draft?.workingHypothesis]);
  if (!inv || !report) return <NoCase />;
  const auto = autoSummary(report);
  const dirty = summary !== null && summary !== report.summary;
  const file = `echoshift-${inv.id}`;

  const exportJson = () => {
    const cons = analysis.clusters.flatMap((c) => c.contradictions);
    download(`${file}.json`, JSON.stringify({ investigation: inv, summary: report.summary, overall: report.overall, risk: report.risk, manifestSha256: manifest,
      evidence: ev.map((e) => ({ id: e.id, name: e.name, source: e.sourceName, sha256: e.sha256, integrity: e.integrity, events: e.parsedLines })),
      contradictions: cons.map((x) => ({ severity: x.severity, title: x.title, a: x.a.sourceName + ': ' + x.a.label, b: x.b.sourceName + ': ' + x.b.label, deltaMs: x.deltaMs })),
      sections: doc?.sections, timeline: report.timeline.map((t) => ({ ts: new Date(t.ts).toISOString(), type: t.type, lane: t.lane, title: t.title })), recommendations: report.recommendations, notes: report.notes, confirmations: cfs }, null, 2), 'application/json');
  };
  const pdf = async () => {
    if (!doc) return;
    setPdfBusy(true);
    try { download(`${file}.pdf`, await docPdf(doc), 'application/pdf'); toast('ok', 'PDF downloaded'); }
    catch (e) { toast('error', `PDF export failed: ${e instanceof Error ? e.message : 'unknown error'}. Use Print / Save as PDF instead.`); }
    setPdfBusy(false);
  };

  return (
    <>
      <div className="no-print">
        <PageHeader title="Reports" sub={<>Forensic report for <b className="text-slate-200">{inv.id}</b>. Edit the narrative, then export. The sheet below is exactly what the PDF contains.</>}
          actions={<>
            <Btn variant="primary" busy={pdfBusy} disabled={!doc || !ev.length} onClick={() => void pdf()}><Download size={15} />Download PDF</Btn>
            <Btn disabled={!doc} onClick={() => { toast('info', 'In the print dialog, choose “Save as PDF” as the destination.'); setTimeout(() => window.print(), 250); }}><Printer size={15} />Print</Btn>
            <Btn disabled={!doc} onClick={() => doc && download(`${file}.md`, docMarkdown(doc), 'text/markdown')}><FileText size={15} />Markdown</Btn>
            <Btn onClick={exportJson}><FileJson size={15} />JSON</Btn></>} />
        {!ev.length ? <NoEvidence what="The report" /> : (
          <Panel title="Edit report" eyebrow="Analyst input" className="mb-6">
            <p className="mb-4"><InfoNote>PDF is generated in your browser (no server involved). Print uses your browser&apos;s own print-to-PDF on the same content.</InfoNote></p>
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <Textarea label="Executive summary" className="min-h-[150px]" value={summary ?? report.summary} onChange={(e) => setSummary(e.target.value)} />
                <div className="mt-2 flex gap-2">
                  <Btn size="sm" variant="primary" disabled={!dirty} onClick={() => { patchReport(inv.id, { summary: summary ?? undefined }); setSummary(null); toast('ok', 'Summary saved'); }}>Save summary</Btn>
                  <Btn size="sm" disabled={!draft?.summary && !dirty} onClick={() => { patchReport(inv.id, { summary: undefined }); setSummary(null); }}><RotateCcw size={13} />Use generated text</Btn></div>
                {draft?.summary && draft.summary !== auto && <p className="mt-2 text-[11px] text-amber-300">Custom summary in use. Generated text would differ as evidence changes.</p>}
              </div>
              <div className="space-y-4">
                <div><Input label="Add a recommendation" value={rec} onChange={(e) => setRec(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && rec.trim()) { patchReport(inv.id, { recommendations: [...(draft?.recommendations ?? []), rec.trim()] }); setRec(''); } }} placeholder="Press Enter to add" />
                  <Btn size="sm" className="mt-2" disabled={!rec.trim()} onClick={() => { patchReport(inv.id, { recommendations: [...(draft?.recommendations ?? []), rec.trim()] }); setRec(''); }}><Plus size={13} />Add</Btn></div>
                {(draft?.recommendations.length ?? 0) > 0 && <ul className="space-y-1 text-xs text-slate-300">{draft!.recommendations.map((x, i) => <li key={i} className="flex items-start gap-2"><span className="flex-1">{x}</span><button type="button" aria-label="Remove recommendation" onClick={() => patchReport(inv.id, { recommendations: draft!.recommendations.filter((_, k) => k !== i) })} className="text-slate-500 hover:text-rose-300">✕</button></li>)}</ul>}
                {report.notes.length > 0 && <div><p className="mb-1 text-xs font-medium text-slate-400">Analyst notes (from assistant)</p><ul className="space-y-1 text-xs text-slate-300">{report.notes.map((n, i) => <li key={i} className="flex gap-2"><span className="flex-1">{n}</span><button type="button" aria-label="Remove note" onClick={() => patchReport(inv.id, { notes: report.notes.filter((_, k) => k !== i) })} className="text-slate-500 hover:text-rose-300">✕</button></li>)}</ul></div>}
              </div>
            </div>
          </Panel>
        )}
      </div>

      {ev.length > 0 && (doc ? <Sheet doc={doc} /> : <div className="mx-auto max-w-[900px]" role="status" aria-label="Building report"><Skeleton className="h-[480px]" /></div>)}
    </>
  );
}

const TONE = { info: 'border-slate-400 bg-slate-50 text-slate-700', warn: 'border-amber-500 bg-amber-50 text-amber-900' };
function Render({ b }: { b: Block }) {
  switch (b.t) {
    case 'p': return <p className="mt-2 whitespace-pre-wrap">{b.text}</p>;
    case 'h3': return <h3 className="keep mt-4 text-[13px] font-bold text-slate-900">{b.text}</h3>;
    case 'ul': return <ul className="mt-2 list-disc space-y-1 pl-5">{b.items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
    case 'ol': return <ol className="mt-2 list-decimal space-y-1 pl-5">{b.items.map((x, i) => <li key={i}>{x}</li>)}</ol>;
    case 'note': return <p className={`keep mt-3 rounded border-l-4 px-3 py-2 text-[11.5px] ${TONE[b.tone]}`}>{b.text}</p>;
    case 'kv': return <dl className="mt-2 space-y-1">{b.rows.map(([k, v]) => <div key={k} className="keep grid grid-cols-[170px_1fr] gap-3"><dt className="text-slate-500">{k}</dt><dd className={/hash/i.test(k) ? 'break-all font-mono text-[10.5px]' : ''}>{v}</dd></div>)}</dl>;
    default: return (
      <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-left text-[11px]"><thead><tr className="border-b border-slate-300 text-slate-500">{b.head.map((h, i) => <th key={i} className="py-1 pr-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{b.rows.map((r, ri) => <tr key={ri} className="keep border-b border-slate-100 align-top">{r.map((c, ci) => <td key={ci} className={`py-1 pr-2 ${b.mono?.includes(ci) ? 'break-all font-mono text-[10px]' : ''}`}>{c}</td>)}</tr>)}</tbody></table></div>
    );
  }
}
function Sheet({ doc }: { doc: ReportDoc }) {
  return (
    <article className="report-sheet mx-auto max-w-[900px] rounded-lg bg-white p-8 text-[13px] leading-relaxed text-slate-800 shadow-2xl md:p-12" aria-label="Forensic report">
      <header className="border-b-2 border-slate-900 pb-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-slate-500">ECHOSHIFT · Digital forensic report</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">{doc.title}</h1>
        <p className="mt-1 text-xs text-slate-600">{doc.subtitle}</p>
        {doc.banner && <p className="mt-2 inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{doc.banner}</p>}
      </header>
      {doc.sections.map((sec, i) => (
        <section key={sec.id} aria-labelledby={`rs-${sec.id}`}><h2 id={`rs-${sec.id}`} className="mt-7 text-base font-bold text-slate-900">{i + 1}. {sec.title}</h2>{sec.blocks.map((b, k) => <Render key={k} b={b} />)}</section>
      ))}
      <footer className="mt-8 border-t border-slate-300 pt-3 text-[10px] text-slate-500">{doc.footer}</footer>
    </article>
  );
}
