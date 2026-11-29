/**
 * Forensic Truth Engine: shared types.
 *
 * Vocabulary used throughout the engine:
 *  - basis 'observed'  : text that appears in an evidence file, or a direct measurement of one (hash, sequence numbers).
 *  - basis 'inferred'  : derived from observed records by a stated rule (causal pairing, absence of a record, coverage).
 *  - basis 'simulated' : a ranked what-if explanation. Never presented as established.
 */
import type { EvidenceItem } from '../types';

/* ------------------------------ trust ------------------------------ */
export type TrustStatus = 'trusted' | 'unverified' | 'modified' | 'compromised';
export const TRUST_ORDER: TrustStatus[] = ['trusted', 'unverified', 'modified', 'compromised'];
export const TRUST_LABEL: Record<TrustStatus, string> = { trusted: 'Trusted', unverified: 'Unverified', modified: 'Modified', compromised: 'Compromised' };
export const TRUST_HELP: Record<TrustStatus, string> = {
  trusted: 'Used as evidence and may corroborate other evidence.',
  unverified: 'Still used, but provenance is not established, so it cannot corroborate anything.',
  modified: 'Content is known or believed to differ from the original. Excluded from every conclusion.',
  compromised: 'Source system or custody chain is believed to be under adversary or unreliable control. Excluded from every conclusion.',
};

/** An analyst's decision about one evidence file. Stored separately: the evidence itself is never altered. */
export interface TrustMark { status: TrustStatus; note?: string; at: number; by: string }
export type TrustMap = Record<string, TrustMark>;
export interface TrustState { status: TrustStatus; origin: 'analyst' | 'auto' | 'default'; reason: string; note?: string }

/** Evidence the engine may rely on at all. */
export const isUsable = (s: TrustStatus) => s === 'trusted' || s === 'unverified';
/** Evidence that may count towards independent corroboration. */
export const isCorroborating = (s: TrustStatus) => s === 'trusted';

/**
 * Effective trust for every evidence file. An analyst mark always wins. Without one, a file whose hash does not match its
 * reference is treated as unverified (a measured fact); everything else is trusted by default, with the reason spelled out.
 */
export function resolveTrust(evidence: EvidenceItem[], marks: TrustMap = {}): Record<string, TrustState> {
  const out: Record<string, TrustState> = {};
  for (const e of evidence) {
    const m = marks[e.id];
    if (m) { out[e.id] = { status: m.status, origin: 'analyst', reason: `Marked ${m.status} by ${m.by}`, note: m.note }; continue; }
    if (e.integrity === 'mismatch') out[e.id] = { status: 'unverified', origin: 'auto', reason: 'SHA-256 does not match the reference hash' };
    else out[e.id] = { status: 'trusted', origin: 'default', reason: e.integrity === 'verified' ? 'SHA-256 matches the reference hash' : 'Hash recorded at ingestion; no reference hash supplied' };
  }
  return out;
}

/* ------------------------------ matrix ------------------------------ */
export type Category = 'OBSERVED' | 'CORROBORATED' | 'CONTRADICTED' | 'UNKNOWN';
export const CATEGORIES: Category[] = ['OBSERVED', 'CORROBORATED', 'CONTRADICTED', 'UNKNOWN'];
export const CATEGORY_HELP: Record<Category, string> = {
  OBSERVED: 'Directly supported by evidence from one source.',
  CORROBORATED: 'Supported by independent evidence from separate systems.',
  CONTRADICTED: 'Challenged by conflicting evidence.',
  UNKNOWN: 'Cannot currently be established.',
};
export type Basis = 'observed' | 'inferred' | 'simulated';

export type CategoryId = 'authentication' | 'application' | 'database' | 'audit' | 'physical' | 'vpn' | 'network_flow' | 'packet_capture' | 'dns' | 'endpoint';
