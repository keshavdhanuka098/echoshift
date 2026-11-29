/** Workspace store. In-memory state with localStorage persistence (no backend exists). Demo records are rebuilt each load. */
import { useSyncExternalStore } from 'react';
import { analyze, type Analysis } from '../lib/forensics/consistency';
import { DEMO_CONFIRMATIONS, DEMO_INVESTIGATIONS, buildDemoEvidence } from '../lib/forensics/demo';
import { verifyEvidence } from '../lib/forensics/parser';
import type { Assumptions, Confirmation, EvidenceItem, Investigation, InvStatus, Settings, Severity, SourceKind } from '../lib/forensics/types';
import { SOURCE_LABEL } from '../lib/forensics/sources';
import type { CustodyEntry } from '../lib/forensics/evidenceDna';
import type { TrustMap, TrustStatus } from '../lib/forensics/truth/types';

const KEY = 'echoshift:workspace:v1';
const MAX_PERSIST_CONTENT = 400_000;
const MAX_PERSIST_EVENTS = 3000;

export interface Toast { id: number; kind: 'ok' | 'error' | 'info'; text: string }
export interface Notice { id: string; at: number; text: string; invId?: string; view?: string }
export interface ReportDraft { summary?: string; recommendations: string[]; notes: string[]; workingHypothesis?: { id: string; note: string; at: number } }

export interface WSState {
  ready: boolean;
  loadError?: string;
  investigations: Investigation[];
  evidence: EvidenceItem[];
  confirmations: Confirmation[];
  activeId: string | null;
  assumptions: Record<string, Assumptions>;
  reports: Record<string, ReportDraft>;
  settings: Settings;
  notices: Notice[];
  readIds: string[];
  custody: Record<string, CustodyEntry[]>;
  /** Analyst trust decisions per investigation, keyed by evidence ID. The evidence itself is never altered. */
  trust: Record<string, TrustMap>;
  toasts: Toast[];
  persistError?: string;
  rerun: number;
  newInvRequest: boolean;
}

interface Persisted {
  v: 1; userInvs: Investigation[]; invOverrides: Record<string, Partial<Investigation>>; hiddenDemo: string[];
  userEvidence: EvidenceItem[]; evOverrides: Record<string, { sourceKind?: SourceKind; referenceSha256?: string }>;
  confirmations: Confirmation[]; assumptions: Record<string, Assumptions>; reports: Record<string, ReportDraft>;
  settings: Settings; activeId: string | null; readIds: string[]; notices: Notice[]; custody?: Record<string, CustodyEntry[]>; trust?: Record<string, TrustMap>;
}

const DEFAULT_SETTINGS: Settings = { analystName: 'Analyst', analystRole: 'Forensic Investigator', tz: 'utc', liveFeed: false, compact: false };

let state: WSState = {
  ready: false, investigations: [], evidence: [], confirmations: [], activeId: null, assumptions: {}, reports: {},
  settings: DEFAULT_SETTINGS, notices: [], readIds: [], custody: {}, trust: {}, toasts: [], rerun: 0, newInvRequest: false,
};
let persisted: Persisted | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (p: Partial<WSState>) => { state = { ...state, ...p }; emit(); };

export const getState = () => state;
export function useWS(): WSState { return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => state); }

/* ---------------- persistence ---------------- */
const blank = (): Persisted => ({
  v: 1, userInvs: [], invOverrides: {}, hiddenDemo: [], userEvidence: [], evOverrides: {}, confirmations: [],
  assumptions: {}, reports: {}, settings: DEFAULT_SETTINGS, activeId: null, readIds: [], notices: [],
});
function load(): Persisted {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const p = JSON.parse(raw) as Persisted;
    return p.v === 1 ? { ...blank(), ...p, settings: { ...DEFAULT_SETTINGS, ...p.settings } } : blank();
  } catch { return blank(); }
}
function save() {
  if (!persisted) return;
  const p = persisted;
  p.settings = state.settings; p.activeId = state.activeId; p.assumptions = state.assumptions; p.reports = state.reports;
  p.custody = state.custody; p.trust = state.trust; p.readIds = state.readIds.slice(-200); p.notices = state.notices.slice(-40);
  p.userInvs = state.investigations.filter((i) => !i.isDemo);
  p.confirmations = state.confirmations.filter((c) => !c.isDemo);
  p.userEvidence = state.evidence.filter((e) => !e.isDemo).map((e) => ({
    ...e,
    events: e.events.slice(0, MAX_PERSIST_EVENTS),
    content: e.content && e.content.length <= MAX_PERSIST_CONTENT ? e.content : undefined,
  }));
  try { localStorage.setItem(KEY, JSON.stringify(p)); if (state.persistError) state = { ...state, persistError: undefined }; }
  catch (e) {
    const msg = e instanceof DOMException && e.name === 'QuotaExceededError' ? 'Browser storage is full. Recent changes exist only in this tab. Export the workspace from Settings.' : 'Browser storage is unavailable. Changes will be lost when this tab closes.';
    if (state.persistError !== msg) { state = { ...state, persistError: msg }; emit(); }
  }
}
const commit = (p: Partial<WSState>) => { set(p); save(); };

/* ---------------- init ---------------- */
let initPromise: Promise<void> | null = null;
export function init(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      persisted = load();
      const demoEv = await buildDemoEvidence();
      const ov = persisted.evOverrides;
      const evidence = [...demoEv.map((e) => applyEvOverride(e, ov[e.id])), ...persisted.userEvidence.map((e) => applyEvOverride(e, ov[e.id]))];
      const demoInv = DEMO_INVESTIGATIONS.filter((i) => !persisted!.hiddenDemo.includes(i.id)).map((i) => ({ ...i, ...persisted!.invOverrides[i.id] }));
      const investigations = [...persisted.userInvs, ...demoInv];
      const activeId = investigations.some((i) => i.id === persisted!.activeId) ? persisted.activeId : (investigations.find((i) => i.id === 'INV-2026-1147') ?? investigations[0])?.id ?? null;
      state = {
        ...state, ready: true, loadError: undefined, investigations, evidence, activeId,
        confirmations: [...DEMO_CONFIRMATIONS.filter((c) => investigations.some((i) => i.id === c.invId)), ...persisted.confirmations],
        assumptions: persisted.assumptions, reports: persisted.reports, settings: persisted.settings, readIds: persisted.readIds, notices: persisted.notices, custody: persisted.custody ?? {}, trust: persisted.trust ?? {},
      };
      emit();
    } catch (e) {
      initPromise = null;
      set({ ready: false, loadError: e instanceof Error ? e.message : String(e) });
    }
  })();
  return initPromise;
}
export function retryInit() { initPromise = null; set({ loadError: undefined }); return init(); }

function applyEvOverride(e: EvidenceItem, o?: { sourceKind?: SourceKind; referenceSha256?: string }): EvidenceItem {
  if (!o) return e;
  let out = e;
  if (o.sourceKind && o.sourceKind !== e.sourceKind) {
    const host = e.sourceName.includes(' · ') ? e.sourceName.split(' · ')[1] : undefined;
    out = { ...out, sourceKind: o.sourceKind, sourceName: host ? `${SOURCE_LABEL[o.sourceKind]} · ${host}` : SOURCE_LABEL[o.sourceKind], sourceConfidence: 'high', sourceReasons: ['assigned manually by analyst'] };
  }
  if (o.referenceSha256) out = { ...out, referenceSha256: o.referenceSha256, integrity: o.referenceSha256 === out.sha256 ? 'verified' : 'mismatch' };
  return out;
}

/* ---------------- toasts & notices ---------------- */
let toastId = 1;
export function toast(kind: Toast['kind'], text: string) {
  const id = toastId++;
  set({ toasts: [...state.toasts, { id, kind, text }] });
  setTimeout(() => dismissToast(id), kind === 'error' ? 7000 : 3800);
}
export const dismissToast = (id: number) => set({ toasts: state.toasts.filter((t) => t.id !== id) });
function notice(n: Omit<Notice, 'id' | 'at'>) { state = { ...state, notices: [...state.notices, { ...n, id: `N-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, at: Date.now() }] }; }
export const markRead = (ids: string[]) => commit({ readIds: [...new Set([...state.readIds, ...ids])] });

/* ---------------- investigations ---------------- */
export interface NewInvestigation { title: string; description: string; severity: Severity; status: InvStatus; tags: string[] }
export function createInvestigation(i: NewInvestigation): string {
  const year = new Date().getFullYear();
  const nums = state.investigations.map((x) => Number(x.id.split('-')[2])).filter((n) => !Number.isNaN(n));
  const id = `INV-${year}-${Math.max(1100, ...nums) + 1}`;
  const now = Date.now();
  const inv: Investigation = { id, ...i, owner: state.settings.analystName, createdAt: now, updatedAt: now, isDemo: false, notes: '' };
  notice({ text: `Investigation ${id} created`, invId: id, view: 'investigations' });
  commit({ investigations: [inv, ...state.investigations], activeId: id });
  toast('ok', `Created ${id}`);
  return id;
}
export function updateInvestigation(id: string, patch: Partial<Investigation>) {
  const cur = state.investigations.find((i) => i.id === id);
  if (!cur) return;
  const next = { ...cur, ...patch, updatedAt: Date.now() };
  if (cur.isDemo && persisted) persisted.invOverrides[id] = { ...persisted.invOverrides[id], ...patch, updatedAt: next.updatedAt };
  commit({ investigations: state.investigations.map((i) => (i.id === id ? next : i)) });
}
export function deleteInvestigation(id: string) {
  const inv = state.investigations.find((i) => i.id === id);
  if (!inv) return;
  if (inv.isDemo && persisted) persisted.hiddenDemo.push(id);
  const investigations = state.investigations.filter((i) => i.id !== id);
  const activeId = state.activeId === id ? investigations[0]?.id ?? null : state.activeId;
  commit({ investigations, evidence: state.evidence.filter((e) => e.invId !== id), confirmations: state.confirmations.filter((c) => c.invId !== id), activeId });
  toast('info', `Removed ${id}${inv.isDemo ? ' (restore demo cases from Settings)' : ''}`);
}
export const requestNewInvestigation = () => set({ newInvRequest: true });
export const clearNewInvestigationRequest = () => set({ newInvRequest: false });
export const setActive = (id: string) => commit({ activeId: id });

/* ---------------- evidence ---------------- */
const logCustody = (id: string, kind: CustodyEntry['kind'], detail: string): Record<string, CustodyEntry[]> => ({ ...state.custody, [id]: [...(state.custody[id] ?? []), { at: Date.now(), kind, detail }].slice(-50) });
export function addEvidence(items: EvidenceItem[]) {
  if (!items.length) return;
  const inv = items[0].invId;
  notice({ text: `${items.length} evidence file${items.length > 1 ? 's' : ''} added to ${inv}`, invId: inv, view: 'evidence' });
  commit({ evidence: [...state.evidence, ...items] });
  touch(inv);
  if (items.some((i) => i.integrity === 'mismatch')) toast('error', 'One or more files do not match their reference hash');
}
const touch = (invId: string) => updateInvestigation(invId, {});
export function removeEvidence(id: string) {
  const ev = state.evidence.find((e) => e.id === id);
  if (!ev) return;
  if (ev.isDemo) { toast('error', 'Demo evidence cannot be removed individually. Remove the demo case or reset in Settings.'); return; }
  commit({ evidence: state.evidence.filter((e) => e.id !== id) });
  touch(ev.invId);
  toast('info', `Removed ${ev.name}`);
}
export function reassignSource(id: string, kind: SourceKind) {
  if (!persisted) return;
  persisted.evOverrides[id] = { ...persisted.evOverrides[id], sourceKind: kind };
  commit({ custody: logCustody(id, 'source_reassigned', `Source set to ${SOURCE_LABEL[kind]}`), evidence: state.evidence.map((e) => (e.id === id ? applyEvOverride(e, { sourceKind: kind }) : e)) });
  toast('ok', `Source set to ${SOURCE_LABEL[kind]}`);
}
export function setReferenceHash(id: string, hash: string) {
  if (!persisted) return;
  const h = hash.trim().toLowerCase();
  persisted.evOverrides[id] = { ...persisted.evOverrides[id], referenceSha256: h };
  commit({ custody: logCustody(id, 'reference_set', `Reference ${h.slice(0, 12)}… ${state.evidence.find((e) => e.id === id)?.sha256 === h ? 'matches' : 'does not match'} the recorded hash`), evidence: state.evidence.map((e) => (e.id === id ? applyEvOverride(e, { referenceSha256: h }) : e)) });
}
export async function verifyOne(id: string): Promise<{ integrity: EvidenceItem['integrity']; note: string } | null> {
  const ev = state.evidence.find((e) => e.id === id);
  if (!ev) return null;
  const r = await verifyEvidence(ev);
  commit({ custody: logCustody(id, 'verified', r.note), evidence: state.evidence.map((e) => (e.id === id ? { ...e, integrity: r.integrity, verifiedAt: r.verifiedAt } : e)) });
  return r;
}

/* ---------------- forensic truth engine: trust marks ---------------- */
/** Record (or clear, with 'trusted' and no note) an analyst's decision about one evidence file. Logged to chain of custody. */
export function setTrustMark(invId: string, evidenceId: string, status: TrustStatus, note?: string) {
  const ev = state.evidence.find((e) => e.id === evidenceId && e.invId === invId);
  if (!ev) return;
  const cur = { ...(state.trust[invId] ?? {}) };
  const prev = cur[evidenceId]?.status;
  if (status === 'trusted' && !note?.trim()) delete cur[evidenceId];
  else cur[evidenceId] = { status, note: note?.trim() || undefined, at: Date.now(), by: state.settings.analystName };
  if ((prev ?? 'default') === (cur[evidenceId]?.status ?? 'default') && (cur[evidenceId]?.note ?? '') === (state.trust[invId]?.[evidenceId]?.note ?? '')) return;
  commit({ trust: { ...state.trust, [invId]: cur }, custody: logCustody(evidenceId, 'trust_marked', `Marked ${status}${note?.trim() ? `: ${note.trim()}` : ''} by ${state.settings.analystName}`) });
}
export function clearTrustMarks(invId: string) {
  if (!Object.keys(state.trust[invId] ?? {}).length) return;
  const { [invId]: _drop, ...rest } = state.trust; void _drop;
  commit({ trust: rest });
  toast('info', 'Trust marks cleared');
}

/* ---------------- confirmations, what-if, reports ---------------- */
export function addConfirmation(c: { invId: string; title: string; note: string; evidenceIds: string[]; ts: number }): string | null {
  if (c.evidenceIds.length < 2) return 'Select at least two evidence files that support this finding.';
  if (c.note.trim().length < 20) return 'Write a rationale of at least 20 characters.';
  if (!c.title.trim()) return 'Give the finding a title.';
  const cf: Confirmation = { ...c, id: `CF-${Date.now()}`, by: state.settings.analystName, at: Date.now(), isDemo: false };
  commit({ confirmations: [...state.confirmations, cf] });
  touch(c.invId);
  toast('ok', 'Manipulation finding recorded');
  return null;
}
export function revokeConfirmation(id: string) {
  const cf = state.confirmations.find((c) => c.id === id);
  if (!cf) return;
  if (cf.isDemo) { toast('error', 'Demo confirmations are read-only.'); return; }
  commit({ confirmations: state.confirmations.filter((c) => c.id !== id) });
}
export function setAssumptions(invId: string, a: Assumptions) { commit({ assumptions: { ...state.assumptions, [invId]: a } }); }
export function patchReport(invId: string, p: Partial<ReportDraft>) {
  const cur = state.reports[invId] ?? { recommendations: [], notes: [] };
  commit({ reports: { ...state.reports, [invId]: { ...cur, ...p } } });
}
export const rerunAnalysis = () => set({ rerun: state.rerun + 1 });
export function updateSettings(p: Partial<Settings>) { commit({ settings: { ...state.settings, ...p } }); }

/* ---------------- workspace data management ---------------- */
export function exportWorkspace(): string {
  save();
  return JSON.stringify({ app: 'echoshift', exportedAt: new Date().toISOString(), data: persisted }, null, 2);
}
export async function importWorkspace(text: string): Promise<string | null> {
  try {
    const j = JSON.parse(text);
    if (j?.app !== 'echoshift' || j?.data?.v !== 1) return 'This file is not an ECHOSHIFT workspace export.';
    localStorage.setItem(KEY, JSON.stringify(j.data));
    initPromise = null; state = { ...state, ready: false }; await init();
    return null;
  } catch (e) { return e instanceof Error ? e.message : 'Import failed'; }
}
export async function resetWorkspace(scope: 'demo' | 'all') {
  if (scope === 'all') { try { localStorage.removeItem(KEY); } catch { /* ignore */ } persisted = blank(); }
  else if (persisted) { persisted.hiddenDemo = []; persisted.invOverrides = {}; persisted.evOverrides = {}; }
  initPromise = null; state = { ...state, ready: false, activeId: null, settings: scope === 'all' ? DEFAULT_SETTINGS : state.settings };
  emit();
  if (scope === 'all' && persisted) { persisted.settings = DEFAULT_SETTINGS; }
  try { localStorage.setItem(KEY, JSON.stringify(persisted)); } catch { /* ignore */ }
  await init();
  toast('ok', scope === 'all' ? 'Workspace cleared' : 'Demo cases restored');
}

/* ---------------- derived: analysis cache ---------------- */
const cache = new Map<string, Analysis>();
export function getAnalysis(invId: string | null, evidence = state.evidence, assumptions = state.assumptions, rerun = state.rerun): Analysis {
  const ev = evidence.filter((e) => e.invId === invId);
  const key = `${invId}|${rerun}|${ev.map((e) => `${e.id}:${e.sourceKind}:${e.integrity}:${e.events.length}`).join(',')}|${JSON.stringify(assumptions[invId ?? ''] ?? {})}`;
  let a = cache.get(key);
  if (!a) { a = analyze(ev, invId ? assumptions[invId] ?? {} : {}); if (cache.size > 60) cache.clear(); cache.set(key, a); }
  return a;
}
export function useAnalysis(invId: string | null): Analysis {
  const s = useWS();
  return getAnalysis(invId, s.evidence, s.assumptions, s.rerun);
}
export const useActive = (): { s: WSState; inv: Investigation | null } => {
  const s = useWS();
  return { s, inv: s.investigations.find((i) => i.id === s.activeId) ?? null };
};
