/**
 * AI Forensic Assistant core. Every statement the assistant makes is a Claim that must cite evidence records.
 * Two providers: a local SIMULATED one (rules over the engine output, no language model) and an optional HTTP backend.
 * Backend replies are validated: claims whose citations do not resolve to real records are flagged as unverified.
 */
import type { Analysis } from './consistency';
import { fmtDelta, pct } from './format';
import { leading, isUndecided, type WhatIf } from './hypotheses';
import type { Reversal } from './reversal';
import { suspiciousEventIds } from './graph';
import type { Confirmation, EvidenceItem, Investigation } from './types';

export interface Cite { evidenceId: string; eventId?: string; label: string }
export interface Claim { text: string; cites: Cite[]; inferred?: boolean }
export interface Reply {
  question: string; headline: string; claims: Claim[]; supporting: Claim[]; contradicting: Claim[]; missing: string[]; next: string[];
  source: 'simulated' | 'backend'; warnings: string[]; unverified: string[]; ms?: number;
}
export interface Ctx { inv: Investigation; evidence: EvidenceItem[]; analysis: Analysis; whatIf: WhatIf | null; reversal: Reversal | null; cfs: Confirmation[]; working?: { id: string; note: string } }

export const QUESTIONS = [
  'Why was this transaction flagged?', 'Which systems disagree?', 'What evidence supports this conclusion?',
  'Which evidence is missing?', 'What is the most likely incident sequence?', 'What should I investigate next?',
];
const EXTRA = ['Is this an attack?', 'Is the evidence intact?'];
export const ALL_SUGGESTIONS = [...QUESTIONS, ...EXTRA];

export function citeEvent(ev: EvidenceItem[], evidenceId: string, eventId?: string): Cite {
  const f = ev.find((e) => e.id === evidenceId); const e = f?.events.find((x) => x.id === eventId);
  return { evidenceId, eventId, label: e ? `${f!.name}:${e.line}` : f?.name ?? evidenceId };
}
const rec = (ev: EvidenceItem[], r: { evidenceId: string; eventId: string }) => citeEvent(ev, r.evidenceId, r.eventId);

type Intent = 'flagged' | 'disagree' | 'support' | 'missing' | 'sequence' | 'next' | 'attack' | 'integrity' | 'file' | 'unknown';
export function intentOf(q: string, ev: EvidenceItem[] = []): { intent: Intent; file?: EvidenceItem } {
  const t = q.toLowerCase();
  const file = ev.find((e) => t.includes(e.id.toLowerCase()) || t.includes(e.name.toLowerCase()));
  if (file) return { intent: 'file', file };
  if (/attack|breach|hack|malicious|intrusion|compromis/.test(t)) return { intent: 'attack' };
  if (/flag|suspicious|why .*(alert|raised)/.test(t)) return { intent: 'flagged' };
  if (/disagree|contradict|conflict|inconsisten|differ/.test(t)) return { intent: 'disagree' };
  if (/support|evidence for|conclusion|backs?|justif/.test(t)) return { intent: 'support' };
  if (/missing|absent|lack|gap|not supplied|collect/.test(t)) return { intent: 'missing' };
  if (/sequence|timeline|order|what happened|likely/.test(t)) return { intent: 'sequence' };
  if (/next|investigate|should i|do now|action|recommend/.test(t)) return { intent: 'next' };
  if (/integrity|hash|intact|authentic|tamper/.test(t)) return { intent: 'integrity' };
  return { intent: 'unknown' };
}

const blank = (q: string): Reply => ({ question: q, headline: '', claims: [], supporting: [], contradicting: [], missing: [], next: [], source: 'simulated', warnings: [], unverified: [] });

export function simulatedReply(q: string, x: Ctx): Reply {
  const r = blank(q);
  const { evidence: ev, analysis: a, whatIf: w } = x;
  const c = a.clusters[0];
  if (!ev.length) { r.headline = `${x.inv.id} has no evidence yet, so there is nothing to analyse.`; r.next = ['Add log files from at least two systems in the Evidence Explorer.']; return r; }
  const { intent, file } = intentOf(q, ev);
  if (intent === 'file' && file) {
    r.headline = `${file.name}: ${file.sourceName}, ${file.parsedLines} events.`;
    r.claims.push({ text: `SHA-256 ${file.sha256.slice(0, 16)}… (${file.integrity === 'verified' ? 'matches a reference hash' : file.integrity === 'mismatch' ? 'DOES NOT match its reference hash' : 'recorded at ingestion, no reference supplied'}).`, cites: [{ evidenceId: file.id, label: file.name }] });
    const flagged = file.events.filter((e) => suspiciousEventIds(a, ev).has(e.id));
    flagged.slice(0, 6).forEach((e) => r.claims.push({ text: `Line ${e.line} is flagged: ${e.message}`, cites: [citeEvent(ev, file.id, e.id)] }));
    file.anomalies.forEach((m) => r.claims.push({ text: `Parser anomaly: ${m}`, cites: [{ evidenceId: file.id, label: file.name }] }));
    return r;
  }
  if (!c) { r.headline = 'No activity appears in two or more independent sources, so there is nothing to cross-check.'; r.next = ['Add logs from other systems covering the same users, addresses and time period.']; return r; }
  const lead = w && !w.nothingToExplain ? leading(w) : null;

  switch (intent) {
    case 'attack': {
      r.headline = `I can't call this an attack. ${c.verdict.headline}.`;
      r.claims.push({ text: c.verdict.detail, cites: c.contradictions.slice(0, 2).flatMap((k) => [rec(ev, k.a), rec(ev, k.b)]) });
      if (lead && w) r.claims.push({ text: `Explanations that involve manipulation or unauthorised access hold ${pct(w.hypotheses.filter((h) => h.kind === 'malicious').reduce((s, h) => s + h.score, 0))} of the simulated score; benign or incomplete-evidence explanations hold the rest. These are not calibrated probabilities.`, cites: lead.supporting.flatMap((e) => e.eventIds.slice(0, 2).map((id) => citeEvent(ev, e.evidenceIds[0] ?? ev[0].id, id))).slice(0, 3) });
      if (x.cfs.length) r.claims.push({ text: `An analyst recorded: "${x.cfs[0].title}".`, cites: x.cfs[0].evidenceIds.map((id) => citeEvent(ev, id)) });
      else r.warnings.push('No manipulation has been confirmed by an analyst.');
      r.next = lead ? lead.nextTests.slice(0, 3) : [];
      break;
    }
    case 'flagged': {
      const cons = a.clusters.flatMap((k) => k.contradictions);
      r.headline = cons.length ? `${cons.length} finding${cons.length > 1 ? 's' : ''} flagged activity for ${c.subject}.` : 'Nothing was flagged by the consistency engine.';
      cons.forEach((k) => r.claims.push({ text: `${k.title}: ${k.explanation}`, cites: [rec(ev, k.a), rec(ev, k.b)] }));
      c.missing.filter((m) => m.real).forEach((m) => r.claims.push({ text: m.detail, cites: [] }));
      r.warnings.push('Flagged means inconsistent or unexpected, not malicious.');
      break;
    }
    case 'disagree': {
      const cons = a.clusters.flatMap((k) => k.contradictions);
      r.headline = cons.length ? `${cons.length} disagreement${cons.length > 1 ? 's' : ''} between systems.` : 'No systems disagree in the evidence supplied.';
      cons.forEach((k) => r.claims.push({ text: `${k.a.sourceName} says “${k.a.label}” but ${k.b.sourceName} says “${k.b.label}” (${fmtDelta(k.deltaMs)} apart, ${k.severity}).`, cites: [rec(ev, k.a), rec(ev, k.b)] }));
      c.relations.forEach((k) => r.supporting.push({ text: `Agreement: ${k.title}. ${k.explanation}`, cites: [rec(ev, k.a), rec(ev, k.b)] }));
      break;
    }
    case 'support': {
      const h = (x.working && w?.hypotheses.find((y) => y.id === x.working!.id)) || lead;
      if (!h || !w) { r.headline = 'There is no discrepancy to build a conclusion on.'; break; }
      r.headline = `Evidence for and against "${h.title}"${x.working ? ' (your working hypothesis)' : ' (currently the top-ranked explanation)'}.`;
      h.supporting.forEach((e) => r.supporting.push({ text: `${e.text}. ${e.note}`, cites: cites(ev, e) }));
      h.contradicting.forEach((e) => r.contradicting.push({ text: `${e.text}. ${e.note}`, cites: cites(ev, e) }));
      h.missing.forEach((e) => r.missing.push(`${e.text}${e.collect ? ` (collect: ${e.collect})` : ''}`));
      r.warnings.push(`Simulated relative score ${pct(h.score)}, not a calibrated probability. Only ${pct(h.coverage)} of what this explanation expects could be checked.`);
      if (isUndecided(w)) r.warnings.push('The ranking is close. The evidence does not yet separate the explanations.');
      break;
    }
    case 'missing': {
      r.headline = 'Evidence that is missing or could not be checked.';
      const seen = new Set<string>();
      w?.hypotheses.flatMap((h) => h.missing).forEach((e) => { if (!seen.has(e.probe)) { seen.add(e.probe); r.missing.push(`${e.text}${e.collect ? `. Needed: ${e.collect}` : ''}`); } });
      c.missing.forEach((m) => r.claims.push({ text: `${m.title}. ${m.detail}`, cites: [] }));
      ev.flatMap((e) => e.anomalies.map((m) => ({ e, m }))).forEach(({ e, m }) => r.claims.push({ text: `${e.name}: ${m}`, cites: [{ evidenceId: e.id, label: e.name }] }));
      if (!r.missing.length && !r.claims.length) r.headline = 'No expected records are missing from the evidence supplied.';
      break;
    }
    case 'sequence': {
      const obs = c.records.filter((k) => k.claim !== 'session_absent').sort((p, q2) => p.ts - q2.ts);
      r.headline = lead ? `Most likely sequence if "${lead.title}" is correct (${pct(lead.score)} simulated${w && isUndecided(w) ? ', not clearly ahead' : ''}).` : 'Observed sequence.';
      obs.forEach((k) => r.claims.push({ text: `${new Date(k.ts).toISOString().slice(11, 23)} UTC · ${k.sourceName}: ${k.label}.`, cites: [rec(ev, k)] }));
      lead?.inferred.forEach((s) => r.claims.push({ text: `${new Date(s.ts).toISOString().slice(11, 23)} UTC · INFERRED: ${s.text}.`, cites: obs.slice(0, 1).map((k) => rec(ev, k)), inferred: true }));
      r.claims.sort((p, q2) => p.text.localeCompare(q2.text));
      r.warnings.push('Lines marked INFERRED are hypothesis steps, not recorded events.');
      break;
    }
    case 'next': {
      r.headline = lead && w ? `Checks that would best separate "${lead.title}" from the alternatives.` : 'Suggested checks.';
      const top = w ? [...w.hypotheses].sort((p, q2) => q2.score - p.score).slice(0, 2) : [];
      const steps: string[] = [];
      top.forEach((h) => h.missing.forEach((e) => { if (e.collect) steps.push(`Collect ${e.collect.toLowerCase()} (settles: ${h.id} ${e.text.toLowerCase()})`); }));
      top.forEach((h) => h.nextTests.filter((t) => !t.startsWith('Collect')).forEach((t) => steps.push(`${t} (tests ${h.id})`)));
      r.next = [...new Set(steps)].slice(0, 7);
      const bad = ev.filter((e) => e.integrity === 'mismatch');
      if (bad.length) r.claims.push({ text: `Re-obtain ${bad.map((e) => e.name).join(', ')} from the source system first: it fails its reference hash.`, cites: bad.map((e) => ({ evidenceId: e.id, label: e.name })) });
      break;
    }
    case 'integrity': {
      const bad = ev.filter((e) => e.integrity === 'mismatch'), none = ev.filter((e) => e.integrity === 'recorded');
      r.headline = `${ev.length - bad.length - none.length} of ${ev.length} files match a reference hash, ${none.length} have none, ${bad.length} fail.`;
      ev.forEach((e) => r.claims.push({ text: `${e.name}: ${e.integrity === 'verified' ? 'matches reference' : e.integrity === 'mismatch' ? 'MISMATCH' : 'hash recorded, no reference'}.`, cites: [{ evidenceId: e.id, label: e.name }] }));
      r.warnings.push('A matching hash shows the bytes are identical to the reference copy. It does not prove the source was authentic.');
      break;
    }
    default: {
      r.headline = 'I can only answer from this case’s evidence. Try one of the suggested questions, or name an evidence file.';
      r.claims.push({ text: `${x.inv.id} has ${ev.length} files and ${a.clusters.reduce((n, k) => n + k.contradictions.length, 0)} contradiction(s). ${c.verdict.headline}.`, cites: ev.slice(0, 2).map((e) => ({ evidenceId: e.id, label: e.name })) });
    }
  }
  const dropped = [...r.claims, ...r.supporting, ...r.contradicting].filter((k) => !k.cites.length);
  if (dropped.length && intent !== 'missing' && intent !== 'flagged') r.warnings.push(`${dropped.length} statement(s) have no direct record to cite.`);
  return r;
}
const cites = (ev: EvidenceItem[], e: { eventIds: string[]; evidenceIds: string[] }): Cite[] => {
  const out: Cite[] = e.eventIds.slice(0, 3).map((id) => { const f = ev.find((x) => x.events.some((y) => y.id === id)); return citeEvent(ev, f?.id ?? e.evidenceIds[0], id); });
  e.evidenceIds.filter((id) => !out.some((o) => o.evidenceId === id)).slice(0, 2).forEach((id) => out.push(citeEvent(ev, id)));
  return out.filter((o) => o.evidenceId);
};

/* ---------------- providers ---------------- */
export interface Provider { id: 'simulated' | 'backend'; label: string; ask(q: string, ctx: Ctx, signal?: AbortSignal): Promise<Reply> }
const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Cancelled', 'AbortError')); });
});
export const simulatedProvider: Provider = {
  id: 'simulated', label: 'Simulated (rules over engine output)',
  async ask(q, ctx, signal) { const t0 = performance.now(); await wait(650, signal); const r = simulatedReply(q, ctx); r.ms = Math.round(performance.now() - t0); return r; },
};

export function compactContext(x: Ctx) {
  const sus = suspiciousEventIds(x.analysis, x.evidence);
  return {
    investigation: { id: x.inv.id, title: x.inv.title, description: x.inv.description },
    evidence: x.evidence.map((e) => ({ id: e.id, name: e.name, source: e.sourceName, sha256: e.sha256, integrity: e.integrity, anomalies: e.anomalies })),
    flaggedEvents: x.evidence.flatMap((e) => e.events.filter((v) => sus.has(v.id)).slice(0, 20).map((v) => ({ id: v.id, evidenceId: e.id, ts: new Date(v.ts).toISOString(), message: v.message }))),
    contradictions: x.analysis.clusters.flatMap((c) => c.contradictions.map((k) => ({ title: k.title, severity: k.severity, a: k.a.eventId, b: k.b.eventId }))),
    hypotheses: x.whatIf?.hypotheses.map((h) => ({ id: h.id, title: h.title, simulatedScore: +h.score.toFixed(3), supporting: h.supporting.map((e) => e.text), contradicting: h.contradicting.map((e) => e.text), missing: h.missing.map((e) => e.text) })) ?? [],
  };
}

/** Validate a backend reply: keep only claims whose citations resolve to real evidence or event ids. */
export function validateReply(raw: unknown, q: string, x: Ctx): Reply {
  const r = blank(q); r.source = 'backend';
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const text = typeof o.answer === 'string' ? o.answer : typeof o.headline === 'string' ? o.headline : '';
  if (!text) throw new Error('The backend reply had no "answer" text.');
  r.headline = text.slice(0, 2000);
  const resolve = (id: unknown): Cite | null => {
    if (typeof id !== 'string') return null;
    const f = x.evidence.find((e) => e.id === id); if (f) return { evidenceId: f.id, label: f.name };
    const f2 = x.evidence.find((e) => e.events.some((v) => v.id === id)); return f2 ? citeEvent(x.evidence, f2.id, id) : null;
  };
  const claims = Array.isArray(o.claims) ? o.claims : [];
  for (const c of claims) {
    const cc = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
    const t = typeof cc.text === 'string' ? cc.text : ''; if (!t) continue;
    const cs = (Array.isArray(cc.cites) ? cc.cites : []).map(resolve).filter(Boolean) as Cite[];
    if (cs.length) r.claims.push({ text: t, cites: cs }); else r.unverified.push(t);
  }
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
  r.missing = strs(o.missing); r.next = strs(o.next);
  if (!claims.length) r.unverified.push(text);
  if (r.unverified.length) r.warnings.push(`${r.unverified.length} statement(s) from the backend cite no valid evidence record. Treat them as unverified.`);
  return r;
}
export function httpProvider(url: string): Provider {
  return {
    id: 'backend', label: `Backend (${new URL(url).host})`,
    async ask(q, ctx, signal) {
      const t0 = performance.now();
      let res: Response;
      try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, context: compactContext(ctx) }), signal }); }
      catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new Error(`Could not reach the AI backend (${e instanceof Error ? e.message : 'network error'}). Check the URL and that it allows requests from this page (CORS).`); }
      if (!res.ok) throw new Error(`The AI backend returned HTTP ${res.status}.`);
      let json: unknown; try { json = await res.json(); } catch { throw new Error('The AI backend did not return valid JSON.'); }
      const r = validateReply(json, q, ctx); r.ms = Math.round(performance.now() - t0); return r;
    },
  };
}
const AI_KEY = 'echoshift:ai-endpoint';
export const getEndpoint = (): string => { try { return localStorage.getItem(AI_KEY) ?? (import.meta.env.VITE_ECHOSHIFT_AI_URL as string | undefined) ?? ''; } catch { return ''; } };
export const setEndpoint = (u: string) => { try { if (u) localStorage.setItem(AI_KEY, u); else localStorage.removeItem(AI_KEY); } catch { /* ignore */ } };
export const providerFor = (url: string): Provider => { if (!url) return simulatedProvider; try { return httpProvider(url); } catch { return simulatedProvider; } };
