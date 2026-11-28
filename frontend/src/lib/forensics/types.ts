/** Shared forensic domain types for the ECHOSHIFT investigation workspace. */

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type InvStatus = 'open' | 'in_review' | 'escalated' | 'closed';

export type SourceKind =
  | 'application' | 'authentication' | 'network' | 'database'
  | 'audit' | 'access_control' | 'vpn' | 'unknown';

/** Normalised meaning of an event, extracted from log text. Drives the consistency engine. */
export type ClaimKind =
  | 'auth_granted' | 'auth_denied' | 'session_present' | 'session_absent'
  | 'data_access' | 'data_change' | 'audit_entry' | 'log_integrity_event'
  | 'physical_entry' | 'remote_session';

export type EventLevel = 'info' | 'warn' | 'alert';
export type LogFormat = 'jsonl' | 'csv' | 'kv' | 'plain';

/** 'verified' = matches an externally supplied reference hash; 'recorded' = hash captured at ingestion only. */
export type IntegrityStatus = 'verified' | 'recorded' | 'mismatch';

export interface LogEvent {
  id: string;
  evidenceId: string;
  line: number;
  ts: number; // epoch ms (UTC)
  tsRaw: string;
  tsAssumedUtc: boolean;
  windowEnd?: number; // for absence claims that cover a time window
  host?: string;
  actor?: string;
  ip?: string;
  session?: string;
  device?: string;
  record?: string;
  seq?: number;
  message: string;
  claim?: ClaimKind;
  level: EventLevel;
  raw: string;
}

export interface SourceGuess {
  kind: SourceKind;
  name: string;
  confidence: 'high' | 'medium' | 'low';
  reasons: string[];
}

export interface EvidenceItem {
  id: string;
  invId: string;
  name: string;
  size: number;
  format: LogFormat;
  sourceKind: SourceKind;
  sourceName: string;
  sourceConfidence: SourceGuess['confidence'];
  sourceReasons: string[];
  sha256: string;
  referenceSha256?: string;
  integrity: IntegrityStatus;
  verifiedAt?: number;
  ingestedAt: number;
  uploadedBy: string;
  isDemo: boolean;
  lineCount: number;
  parsedLines: number;
  anomalies: string[];
  events: LogEvent[];
  /** Original text, kept so integrity can be re-verified. May be absent if it was too large to persist. */
  content?: string;
}

export interface Investigation {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  status: InvStatus;
  owner: string;
  createdAt: number;
  updatedAt: number;
  tags: string[];
  isDemo: boolean;
  notes: string;
}

export interface Confirmation {
  id: string;
  invId: string;
  title: string;
  note: string;
  evidenceIds: string[];
  ts: number;
  by: string;
  at: number;
  isDemo: boolean;
}

export interface Settings {
  analystName: string;
  analystRole: string;
  tz: 'utc' | 'local';
  liveFeed: boolean;
  compact: boolean;
}

/** What-if findings an analyst can add to test how conclusions move. */
export type AssumptionKey = 'netSensorDrops' | 'authChainIntact' | 'authChainBroken' | 'appCacheFallback' | 'svcKeyAnomalous';
export type Assumptions = Partial<Record<AssumptionKey, boolean>>;
