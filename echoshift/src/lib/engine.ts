/** Evidence engine: sample dataset + real SHA-256 helpers used by the landing page and the boot sequence. */
export type Status = 'ok' | 'conflict';
export interface EvNode { id: string; label: string; sys: string; ev: string; t: string; x: number; y: number }
export interface EvEdge { a: string; b: string; status: Status; note: string }

/** Landing-page preview of bundled demo case INV-2026-1152. Every node is an event present in the demo evidence files (see forensics/demo.ts). */
export const NODES: EvNode[] = [
  { id: 'vpn', label: 'VPN session opened', sys: 'VPN Gateway', ev: 'EV-1152-VPN', t: '02:09:41Z', x: 300, y: 56 },
  { id: 'acc', label: 'Badge #2291 accepted', sys: 'Access Control', ev: 'EV-1152-ACC', t: '02:14:07Z', x: 84, y: 150 },
  { id: 'db', label: 'UPDATE record #4471', sys: 'Database', ev: 'EV-1152-DB', t: '02:15:30Z', x: 300, y: 236 },
  { id: 'rot', label: 'Log rotated early', sys: 'VPN Gateway', ev: 'EV-1152-VPN', t: '02:41:02Z', x: 516, y: 150 },
  { id: 'aud', label: 'Audit entry missing', sys: 'Audit Trail', ev: 'EV-1152-AUD', t: 'seq 1180 → 1203', x: 516, y: 304 },
];
export const EDGES: EvEdge[] = [
  { a: 'acc', b: 'vpn', status: 'conflict', note: 'Same user (e.lindqvist) badged in at Door 3B while a VPN session from 203.0.113.58 was open' },
  { a: 'vpn', b: 'db', status: 'ok', note: 'VPN session (02:09:41Z) precedes the record edit (02:15:30Z)' },
  { a: 'acc', b: 'db', status: 'ok', note: 'Badge event precedes the edit by 83 seconds: order is plausible' },
  { a: 'db', b: 'aud', status: 'conflict', note: 'Edit at seq 5521 has no audit entry: audit sequence jumps 1180 → 1203' },
  { a: 'vpn', b: 'rot', status: 'conflict', note: 'VPN log was rotated at 02:41:02Z, ahead of its 03:00 schedule' },
];
export const agreement = (edges: EvEdge[] = EDGES) => ({ ok: edges.filter((e) => e.status === 'ok').length, total: edges.length });
/** Kept for API compatibility: share of links that agree, as a rounded percentage. */
export const consistency = (edges: EvEdge[] = EDGES) =>
  Math.round((edges.filter((e) => e.status === 'ok').length / edges.length) * 100);

export const TIMELINE = [
  { t: '02:09:41', sys: 'VPN Gateway', ev: 'EV-1152-VPN', text: 'VPN session opened by e.lindqvist from 203.0.113.58, device UNREGISTERED-9c1e', flag: true },
  { t: '02:14:07', sys: 'Access Control', ev: 'EV-1152-ACC', text: 'Badge #2291 accepted at Door 3B (e.lindqvist)', flag: true },
  { t: '02:15:30', sys: 'Database', ev: 'EV-1152-DB', text: 'Record #4471 amount modified 18400 → 184000 (seq 5521)', flag: false },
  { t: '02:16:20', sys: 'Audit Trail', ev: 'EV-1152-AUD', text: 'Entry seq 1203 written; previous entry is seq 1180, so 22 sequence numbers are absent', flag: true },
  { t: '02:41:02', sys: 'VPN Gateway', ev: 'EV-1152-VPN', text: 'Session terminated; log rotated early (scheduled 03:00)', flag: true },
];

export async function sha256Hex(input: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('WebCrypto unavailable');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const SHA256_ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
