import { describe, expect, it } from 'vitest';
import { buildDemoEvidence } from '../src/lib/forensics/demo';
import { analyze } from '../src/lib/forensics/consistency';
import { identifySource, parseLog, parseTimestamp, ingestText, verifyEvidence } from '../src/lib/forensics/parser';

const inv = async (id: string) => (await buildDemoEvidence()).filter((e) => e.invId === id);

describe('parser', () => {
  it('parses ISO, offset, syslog and epoch timestamps', () => {
    expect(parseTimestamp('2026-11-24T02:14:07.212Z')!.ms).toBe(Date.UTC(2026, 10, 24, 2, 14, 7, 212));
    expect(parseTimestamp('2026-11-24T07:44:07+05:30')!.ms).toBe(Date.UTC(2026, 10, 24, 2, 14, 7));
    expect(parseTimestamp('2026-11-24 02:14:07')!.assumedUtc).toBe(true);
    expect(parseTimestamp('Nov 24 02:14:07', 2026)!.ms).toBe(Date.UTC(2026, 10, 24, 2, 14, 7));
    expect(parseTimestamp('1795574047')!.ms).toBe(1795574047000);
    expect(parseTimestamp('not a time')).toBeNull();
  });
  it('identifies every demo source correctly', async () => {
    const ev = await buildDemoEvidence();
    const want: Record<string, string> = { 'app-srv-02.jsonl': 'application', 'auth-01.log': 'authentication', 'netmon-edge1.csv': 'network', 'db-fin-01.kv.log': 'database', 'access-control.csv': 'access_control', 'vpn-gw-1.log': 'vpn', 'finance-db.log': 'database', 'audit-trail.log': 'audit', 'payments-ledger.jsonl': 'database' };
    for (const e of ev) expect(e.sourceKind, e.name).toBe(want[e.name]);
  });
  it('detects bad lines and sequence gaps', () => {
    const p = parseLog('2026-01-01T00:00:00Z a seq=1 msg="x"\ngarbage\n2026-01-01T00:00:01Z a seq=5 msg="y"', 'E');
    expect(p.events).toHaveLength(2);
    expect(p.anomalies.join()).toMatch(/Sequence gap 1 → 5/);
  });
  it('hashes and detects tampering on re-verify', async () => {
    const e = await ingestText({ id: 'x', invId: 'i', name: 'a.log', text: '2026-01-01T00:00:00Z h msg="LOGIN SUCCESSFUL"', uploadedBy: 'u', isDemo: false });
    expect(e.sha256).toHaveLength(64);
    expect((await verifyEvidence(e)).integrity).toBe('recorded');
    expect((await verifyEvidence({ ...e, content: e.content + ' ' })).integrity).toBe('mismatch');
  });
});

describe('consistency engine: demo scenario INV-1147', () => {
  it('finds the four-source contradiction and refuses to call it an attack', async () => {
    const a = analyze(await inv('INV-2026-1147'));
    const c = a.clusters[0];
    expect(c.cards.map((r) => r.label).sort()).toEqual(['LOGIN REJECTED', 'LOGIN SUCCESSFUL', 'NO ACTIVE SESSION', 'SENSITIVE RECORD ACCESSED']);
    expect(c.contradictions.map((x) => x.rule).sort()).toEqual(['access-after-denial', 'access-no-session', 'auth-conflict', 'login-no-session']);
    expect(c.verdict.level).toBe('inconsistent');
    expect(c.corroboration).toBe(0);
    expect(c.hypotheses[0].prob - c.hypotheses[1].prob).toBeLessThan(0.15);
    expect(c.missing[0].real).toBe(false);
    console.log(c.hypotheses.map((h) => `${h.id} ${(h.prob * 100).toFixed(0)}%`).join(' '), 'score', c.score, 'hw', c.halfWidth);
  });
  it('what-if evidence moves conclusions, and needs 2+ independent indicators to escalate', async () => {
    const ev = await inv('INV-2026-1147');
    expect(analyze(ev, { svcKeyAnomalous: true }).clusters[0].verdict.level).toBe('inconsistent');
    const both = analyze(ev, { svcKeyAnomalous: true, authChainBroken: true }).clusters[0];
    expect(both.verdict.level).toBe('suspicious');
    expect(analyze(ev, { appCacheFallback: true }).clusters[0].hypotheses[0].id).toBe('stale');
  });
});

describe('other demo cases', () => {
  it('INV-1152 is suspicious with real missing audit entry', async () => {
    const a = analyze(await inv('INV-2026-1152'));
    expect(a.globalIndicators).toEqual({ integrityMismatch: true, sequenceGap: true, logRotation: true });
    expect(a.clusters[0].verdict.level).toBe('suspicious');
    expect(a.clusters[0].missing.some((m) => m.real)).toBe(true);
  });
  it('INV-1160 is consistent', async () => {
    const a = analyze(await inv('INV-2026-1160'));
    expect(a.clusters[0].verdict.level).toBe('consistent');
    expect(a.clusters[0].score).toBe(100);
  });
  it('empty evidence gives no clusters', () => { expect(analyze([]).clusters).toEqual([]); });
});
