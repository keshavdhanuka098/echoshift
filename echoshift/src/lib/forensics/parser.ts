/** Log ingestion: format detection, timestamp/event extraction, source identification and SHA-256 integrity. */
import type { ClaimKind, EventLevel, EvidenceItem, IntegrityStatus, LogEvent, LogFormat, SourceGuess, SourceKind } from './types';
import { SOURCE_LABEL } from './sources';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_LINES = 50_000;

/* ---------------- hashing ---------------- */
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha256Bytes(data: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('WebCrypto unavailable: cannot compute SHA-256 in this browser context');
  return hex(await crypto.subtle.digest('SHA-256', data));
}
export const sha256Text = (s: string) => sha256Bytes(new TextEncoder().encode(s));
export const isSha256 = (s: string) => /^[a-f0-9]{64}$/i.test(s.trim());

/* ---------------- timestamps ---------------- */
const ISO = /(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,6}))?\s*(Z|[+-]\d{2}:?\d{2})?/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SYSLOG = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\b/;

export interface Ts { ms: number; assumedUtc: boolean; raw: string }

export function parseTimestamp(s: string, refYear = new Date().getUTCFullYear()): Ts | null {
  const t = s.trim();
  if (/^\d{13}$/.test(t)) return { ms: Number(t), assumedUtc: false, raw: t };
  if (/^\d{10}(\.\d+)?$/.test(t)) return { ms: Math.round(Number(t) * 1000), assumedUtc: false, raw: t };
  const m = ISO.exec(s);
  if (m) {
    const [, y, mo, d, h, mi, sec, frac, tz] = m;
    if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +h > 23 || +mi > 59 || +sec > 60 || +y < 1990 || +y > 2100) return null;
    let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec, frac ? Number(frac.padEnd(3, '0').slice(0, 3)) : 0);
    if (tz && tz !== 'Z') {
      const sign = tz[0] === '-' ? -1 : 1, digits = tz.slice(1).replace(':', '');
      ms -= sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4))) * 60_000;
    }
    return { ms, assumedUtc: !tz, raw: m[0].trim() };
  }
  const sl = SYSLOG.exec(s);
  if (sl) {
    const mon = MONTHS.indexOf(sl[1].toLowerCase());
    return { ms: Date.UTC(refYear, mon, +sl[2], +sl[3], +sl[4], +sl[5]), assumedUtc: true, raw: sl[0] };
  }
  return null;
}

/* ---------------- claim classification ---------------- */
const CLAIM_RULES: [ClaimKind, RegExp][] = [
  ['log_integrity_event', /logs?\s+(was\s+|were\s+)?(rotated|cleared|truncated|deleted)|rotation\s+(early|forced)/i],
  ['remote_session', /vpn\s+session\s+(opened|established)|remote\s+(login|session)\s+(opened|established)/i],
  ['session_absent', /no\s+active\s+session|session\s+not\s+found|no\s+session\s+(found|observed)/i],
  ['auth_denied', /(login|authentication|auth|sign-?in)\s+(rejected|failed|failure|denied|refused)|invalid\s+(credentials|password|totp)/i],
  ['auth_granted', /(login|authentication|auth|sign-?in)\s+(successful|success|accepted|granted)|authenticated\s+successfully/i],
  ['audit_entry', /audit\s+(entry|record)\s+(written|created)/i],
  ['data_access', /records?\s+accessed|record\s+read|data\s+(read|export)/i],
  ['data_change', /record\s+(modified|updated|deleted)|batch\s+posted|amount\s+(changed|modified)/i],
  ['physical_entry', /badge\s+(accepted|swipe)|door\s+(opened|unlocked)|entry\s+granted/i],
  ['session_present', /(network|tunnel|flow)\s+session\s+(active|established)|active\s+session/i],
];
export function classify(text: string): ClaimKind | undefined {
  for (const [k, re] of CLAIM_RULES) if (re.test(text)) return k;
  return undefined;
}
const levelFor = (c?: ClaimKind): EventLevel =>
  c === 'log_integrity_event' ? 'alert' : c === 'auth_denied' || c === 'session_absent' ? 'warn' : 'info';

/* ---------------- line parsing helpers ---------------- */
const KV = /([A-Za-z_][\w.-]*)=("([^"]*)"|[^\s,;]+)/g;
function kvPairs(s: string): Record<string, string> {
  const o: Record<string, string> = {};
  for (const m of s.matchAll(KV)) o[m[1].toLowerCase()] = m[3] ?? m[2];
  return o;
}
export function splitCsv(line: string): string[] {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
const pick = (f: Record<string, string>, keys: string[]) => { for (const k of keys) if (f[k] !== undefined && f[k] !== '') return f[k]; };
const TS_KEYS = ['ts', 'timestamp', 'time', '@timestamp', 'datetime', 'date', 'event_time', 'window_start'];

function flatten(o: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (v && typeof v === 'object') flatten(v, prefix + k.toLowerCase() + '.', out);
      else out[(prefix + k).toLowerCase()] = String(v ?? '');
    }
  }
  return out;
}

export function detectFormat(lines: string[]): LogFormat {
  const first = lines.find((l) => l.trim());
  if (!first) return 'plain';
  if (first.trim().startsWith('{')) return 'jsonl';
  const cols = splitCsv(first);
  if (cols.length >= 3 && !parseTimestamp(first) && !/=/.test(first)) return 'csv';
  if (Object.keys(kvPairs(first)).length >= 2) return 'kv';
  return 'plain';
}

export interface ParsedLog { format: LogFormat; events: LogEvent[]; anomalies: string[]; lineCount: number; parsedLines: number }

export function parseLog(text: string, evidenceId: string, refYear?: number): ParsedLog {
  const all = text.replace(/^﻿/, '').split(/\r?\n/);
  const truncated = all.length > MAX_LINES;
  const lines = truncated ? all.slice(0, MAX_LINES) : all;
  const format = detectFormat(lines);
  const events: LogEvent[] = [];
  let header: string[] | null = null, headerSeen = false, nonEmpty = 0;

  lines.forEach((raw, idx) => {
    if (!raw.trim()) return;
    nonEmpty++;
    let fields: Record<string, string> = {};
    let ts: Ts | null = null, host: string | undefined, structured = false;

    if (format === 'jsonl') {
      try { fields = flatten(JSON.parse(raw)); structured = true; } catch { return; }
    } else if (format === 'csv') {
      if (!headerSeen) { headerSeen = true; header = splitCsv(raw).map((h) => h.toLowerCase()); return; }
      const vals = splitCsv(raw);
      header!.forEach((h, i) => { fields[h] = vals[i] ?? ''; });
      structured = true;
    } else {
      fields = kvPairs(raw);
    }

    if (structured) {
      for (const k of TS_KEYS) {
        const v = fields[k]; if (!v) continue;
        ts = parseTimestamp(v, refYear); if (ts) break;
      }
    } else {
      ts = parseTimestamp(raw, refYear);
      if (ts) {
        const rest = raw.replace(ts.raw, '').trim().split(/\s+/)[0];
        if (rest && !rest.includes('=') && !rest.endsWith(':')) host = rest;
      }
    }
    if (!ts) return;

    host = host ?? pick(fields, ['host', 'hostname', 'sensor', 'node', 'reader', 'server']);
    const ip = ((): string | undefined => {
      const v = pick(fields, ['ip', 'src_ip', 'client_ip', 'source_ip', 'src', 'remote_addr', 'remote_ip']);
      if (v && IPV4.test(v)) return IPV4.exec(v)![0];
      return IPV4.exec(raw)?.[0];
    })();
    const windowRaw = pick(fields, ['window_end', 'end', 'until']);
    const message = pick(fields, ['message', 'msg'])
      ?? ([pick(fields, ['result', 'state', 'status']), pick(fields, ['note', 'reason'])].filter(Boolean).join(' · ')
        || pick(fields, ['event', 'action'])
        || raw.replace(ts.raw, '').trim().slice(0, 200));
    const claim = classify(raw);
    const seqRaw = pick(fields, ['seq', 'sequence', 'seq_no', 'rec_no', 'record_no']);
    events.push({
      id: `${evidenceId}#${idx + 1}`, evidenceId, line: idx + 1,
      ts: ts.ms, tsRaw: ts.raw, tsAssumedUtc: ts.assumedUtc,
      windowEnd: windowRaw ? parseTimestamp(windowRaw, refYear)?.ms : undefined,
      host,
      actor: pick(fields, ['app_user', 'user', 'username', 'usr', 'uid', 'actor', 'account', 'subject', 'principal']),
      ip,
      session: pick(fields, ['session', 'session_id', 'sid', 'sess']),
      device: pick(fields, ['device', 'device_id', 'asset']),
      record: pick(fields, ['record', 'record_id', 'txn', 'transaction', 'tx_id', 'batch', 'batch_id']),
      seq: seqRaw && /^\d+$/.test(seqRaw) ? Number(seqRaw) : undefined,
      message: message.length > 200 ? message.slice(0, 200) + '…' : message,
      claim, level: levelFor(claim), raw: raw.length > 600 ? raw.slice(0, 600) + '…' : raw,
    });
  });

  const anomalies: string[] = [];
  const assumed = events.filter((e) => e.tsAssumedUtc).length;
  if (assumed) anomalies.push(`Timezone missing on ${assumed} timestamp${assumed > 1 ? 's' : ''}; interpreted as UTC`);
  let ooo = 0;
  for (let i = 1; i < events.length; i++) if (events[i].ts < events[i - 1].ts - 1000) ooo++;
  if (ooo) anomalies.push(`${ooo} out-of-order timestamp${ooo > 1 ? 's' : ''} (possible clock change or reordering)`);
  const seqd = events.filter((e) => e.seq !== undefined);
  let gaps = 0;
  for (let i = 1; i < seqd.length; i++) {
    const d = seqd[i].seq! - seqd[i - 1].seq!;
    if (d > 1 && gaps++ < 5) anomalies.push(`Sequence gap ${seqd[i - 1].seq} → ${seqd[i].seq} (${d - 1} entries missing)`);
  }
  if (nonEmpty && events.length / nonEmpty < 0.8) anomalies.push(`${nonEmpty - events.length - (format === 'csv' ? 1 : 0)} of ${nonEmpty} lines had no recognisable timestamp`);
  if (truncated) anomalies.push(`File exceeds ${MAX_LINES.toLocaleString()} lines; only the first ${MAX_LINES.toLocaleString()} were parsed`);
  return { format, events, anomalies, lineCount: nonEmpty, parsedLines: events.length };
}

/* ---------------- source identification ---------------- */
const NAME_TOKENS: Record<Exclude<SourceKind, 'unknown'>, string[]> = {
  application: ['app', 'application', 'portal', 'web', 'api', 'webapp', 'appsrv'],
  authentication: ['auth', 'authd', 'sso', 'idp', 'ldap', 'radius', 'kerberos', 'iam', 'login'],
  network: ['net', 'netmon', 'network', 'flow', 'flows', 'firewall', 'fw', 'ids', 'zeek', 'pcap'],
  database: ['db', 'sql', 'database', 'oracle', 'postgres', 'mysql', 'ledger', 'dbms'],
  audit: ['audit', 'trail'],
  access_control: ['badge', 'access', 'door', 'reader', 'physical'],
  vpn: ['vpn', 'gw', 'gateway'],
};
const CONTENT_HINTS: Record<Exclude<SourceKind, 'unknown'>, RegExp> = {
  application: /finance-portal|https?:|endpoint|report\.open|health\.check|"service"/gi,
  authentication: /authd|sshd|ldap|kerberos|totp|\bmfa\b|radius|credential|method=/gi,
  network: /src_ip|dst_ip|dst_port|sensor|packets|netflow|firewall|no active session/gi,
  database: /\bselect\b|\binsert\b|\bupdate\b|principal=|classification=|\bsql\b|record=|batch/gi,
  audit: /audit[ _-]?(entry|trail|level)|\bseq=|trail/gi,
  access_control: /badge|door|reader|turnstile/gi,
  vpn: /vpn|tunnel|wireguard|ipsec/gi,
};

export function identifySource(filename: string, text: string): SourceGuess {
  const tokens = new Set(filename.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const sample = text.split(/\r?\n/).slice(0, 80).join('\n');
  const scores: [SourceKind, number][] = [];
  const reasons: Record<string, string[]> = {};
  (Object.keys(NAME_TOKENS) as Exclude<SourceKind, 'unknown'>[]).forEach((k) => {
    let s = 0;
    const hit = NAME_TOKENS[k].find((t) => tokens.has(t));
    if (hit) { s += 3; (reasons[k] ??= []).push(`filename contains "${hit}"`); }
    const c = Math.min(3, (sample.match(CONTENT_HINTS[k]) ?? []).length);
    if (c) { s += c; (reasons[k] ??= []).push(`${c} content marker${c > 1 ? 's' : ''}`); }
    scores.push([k, s]);
  });
  scores.sort((a, b) => b[1] - a[1]);
  const [top, topS] = scores[0], second = scores[1][1];
  if (topS === 0) return { kind: 'unknown', name: SOURCE_LABEL.unknown, confidence: 'low', reasons: ['no filename or content markers matched'] };
  const confidence = topS >= 5 && topS >= 2 * second ? 'high' : topS >= 3 ? 'medium' : 'low';
  return { kind: top, name: SOURCE_LABEL[top], confidence, reasons: reasons[top] ?? [] };
}

function commonHost(events: LogEvent[]): string | undefined {
  const c = new Map<string, number>();
  for (const e of events) if (e.host) c.set(e.host, (c.get(e.host) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/* ---------------- ingestion ---------------- */
export interface IngestArgs {
  id: string; invId: string; name: string; text: string; bytes?: Uint8Array;
  referenceSha256?: string; uploadedBy: string; isDemo: boolean; refYear?: number; now?: number;
  sourceKind?: SourceKind;
}

export async function ingestText(a: IngestArgs): Promise<EvidenceItem> {
  const enc = new TextEncoder().encode(a.text);
  const raw = a.bytes ?? enc;
  const sha256 = await sha256Bytes(raw);
  const parsed = parseLog(a.text, a.id, a.refYear);
  const guess = identifySource(a.name, a.text);
  const kind = a.sourceKind ?? guess.kind;
  const anomalies = [...parsed.anomalies];
  let content: string | undefined = a.text;
  if (a.bytes && (await sha256Bytes(enc)) !== sha256) {
    content = undefined;
    anomalies.push('Original bytes are not reproducible from decoded text (non-UTF-8 content); in-app re-verification unavailable');
  }
  const ref = a.referenceSha256?.trim().toLowerCase();
  const integrity: IntegrityStatus = ref ? (ref === sha256 ? 'verified' : 'mismatch') : 'recorded';
  const host = commonHost(parsed.events);
  return {
    id: a.id, invId: a.invId, name: a.name, size: raw.byteLength, format: parsed.format,
    sourceKind: kind, sourceName: host ? `${SOURCE_LABEL[kind]} · ${host}` : SOURCE_LABEL[kind],
    sourceConfidence: a.sourceKind ? 'high' : guess.confidence,
    sourceReasons: a.sourceKind ? ['assigned manually by analyst'] : guess.reasons,
    sha256, referenceSha256: ref, integrity, verifiedAt: a.now ?? Date.now(), ingestedAt: a.now ?? Date.now(),
    uploadedBy: a.uploadedBy, isDemo: a.isDemo, lineCount: parsed.lineCount, parsedLines: parsed.parsedLines,
    anomalies, events: parsed.events, content,
  };
}

/** Re-hash retained content and compare with the ingestion hash and (if any) the reference hash. */
export async function verifyEvidence(ev: EvidenceItem): Promise<{ integrity: IntegrityStatus; verifiedAt: number; note: string }> {
  const now = Date.now();
  if (ev.content === undefined) return { integrity: ev.integrity, verifiedAt: now, note: 'Original bytes were not retained, so the hash cannot be recomputed in this session.' };
  const h = await sha256Text(ev.content);
  if (h !== ev.sha256) return { integrity: 'mismatch', verifiedAt: now, note: 'Recomputed hash differs from the hash recorded at ingestion: the stored copy has changed.' };
  if (ev.referenceSha256) {
    return ev.referenceSha256 === h
      ? { integrity: 'verified', verifiedAt: now, note: 'Recomputed hash matches both the ingestion hash and the supplied reference hash.' }
      : { integrity: 'mismatch', verifiedAt: now, note: 'File is unchanged since ingestion but does NOT match the supplied reference hash: it differs from the copy the reference was taken from.' };
  }
  return { integrity: 'recorded', verifiedAt: now, note: 'Recomputed hash matches the hash recorded at ingestion. No external reference hash was supplied, so provenance before ingestion is unverified.' };
}

export function looksBinary(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 4096);
  let bad = 0;
  for (let i = 0; i < n; i++) if (bytes[i] === 0) bad++;
  return bad > 0;
}

/** Read a browser File into an IngestArgs-compatible payload, or throw a human-readable error. */
export async function readFileForIngest(file: File): Promise<{ text: string; bytes: Uint8Array }> {
  if (file.size === 0) throw new Error('File is empty');
  if (file.size > MAX_FILE_BYTES) throw new Error(`File is ${(file.size / 1048576).toFixed(1)} MB; the limit is ${MAX_FILE_BYTES / 1048576} MB`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (looksBinary(bytes)) throw new Error('File appears to be binary. Upload a text log (.log, .txt, .csv, .json, .jsonl)');
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  return { text, bytes };
}
