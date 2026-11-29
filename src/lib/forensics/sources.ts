import type { ClaimKind, Severity, SourceKind, InvStatus } from './types';

export const SOURCE_LABEL: Record<SourceKind, string> = {
  application: 'Application Server',
  authentication: 'Authentication Server',
  network: 'Network Monitor',
  database: 'Database',
  audit: 'Audit Trail',
  access_control: 'Access Control',
  vpn: 'VPN Gateway',
  unknown: 'Unidentified Source',
};

/** Prior reliability of each kind of system as a record keeper (heuristic, shown to the analyst). */
export const BASE_RELIABILITY: Record<SourceKind, number> = {
  authentication: 0.9, audit: 0.9, database: 0.88, access_control: 0.8,
  vpn: 0.78, network: 0.75, application: 0.7, unknown: 0.5,
};

export const CLAIM_LABEL: Record<ClaimKind, string> = {
  auth_granted: 'Authentication granted',
  auth_denied: 'Authentication denied',
  session_present: 'Session present',
  session_absent: 'No session observed',
  data_access: 'Data accessed',
  data_change: 'Data modified',
  audit_entry: 'Audit entry written',
  log_integrity_event: 'Log integrity event',
  physical_entry: 'Physical entry',
  remote_session: 'Remote session',
};

/** Claims that assert that activity happened vs. claims that deny / fail to corroborate it. */
export const AFFIRMS: ClaimKind[] = ['auth_granted', 'session_present', 'data_access', 'data_change', 'physical_entry', 'remote_session'];
export const DENIES: ClaimKind[] = ['auth_denied', 'session_absent'];

export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];
export const SEVERITY_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1 };
export const STATUS_LABEL: Record<InvStatus, string> = { open: 'Open', in_review: 'In review', escalated: 'Escalated', closed: 'Closed' };
export const STATUSES: InvStatus[] = ['open', 'in_review', 'escalated', 'closed'];

/** Display text for an event's claim, matching the terminology analysts see in source logs. */
export const CLAIM_SHORT: Record<ClaimKind, string> = {
  auth_granted: 'LOGIN SUCCESSFUL', auth_denied: 'LOGIN REJECTED', session_absent: 'NO ACTIVE SESSION',
  session_present: 'SESSION ACTIVE', data_access: 'SENSITIVE RECORD ACCESSED', data_change: 'RECORD MODIFIED',
  audit_entry: 'AUDIT ENTRY WRITTEN', log_integrity_event: 'LOG ROTATED / ALTERED', physical_entry: 'BADGE ACCEPTED', remote_session: 'VPN SESSION OPENED',
};
