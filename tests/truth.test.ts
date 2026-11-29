import { describe, expect, it } from 'vitest';
import { buildDemoEvidence } from '../src/lib/forensics/demo';
import { ingestText } from '../src/lib/forensics/parser';
import type { EvidenceItem } from '../src/lib/forensics/types';
import {
  CATEGORIES, NOMINAL_CLOCK_TOLERANCE_MS, QUESTIONS, buildTruthReport, classifyTimestamp, independenceKey, isUsable, resolveTrust,
  type Category, type TrustMap, type TrustStatus, type TruthReport,
} from '../src/lib/forensics/truth';

const demo = async (id: string) => (await buildDemoEvidence()).filter((e) => e.invId === id);
const mk = (id: string, name: string, text: string, ref?: string) => ingestText({ id, invId: 'T', name, text, uploadedBy: 't', isDemo: false, refYear: 2026, now: 0, referenceSha256: ref });
const mark = (id: string, status: TrustStatus): TrustMap => ({ [id]: { status, at: 0, by: 'tester' } });
const find = (r: TruthReport, pred: (s: string) => boolean) => CATEGORIES.flatMap((k) => r.matrix[k]).find((x) => pred(x.conclusion.statement));
const catOf = (r: TruthReport, id: string): Category | undefined => CATEGORIES.find((k) => r.matrix[k].some((x) => x.conclusion.id === id));

/* ----- synthetic case: the same login/data/audit chain written by four independent systems ----- */
const auth = (t: string, u = 'u1', ip = '10.0.0.1') => `${t} auth-01 authd[1]: user=${u} src=${ip} method=pw result="LOGIN ACCEPTED"`;
const app = (t: string, u = 'u1', ip = '10.0.0.1', s = 'S1') => JSON.stringify({ ts: t, host: 'app-1', user: u, ip, session: s, message: 'LOGIN SUCCESSFUL' });
const db = (t: string, s = 'S1') => `${t} db-1 principal=svc user=u1 session=${s} client_ip=10.0.0.9 action=SELECT record=#9 msg="RECORD MODIFIED"`;
const aud = (t: string, seq = 1) => `${t} audit-1 seq=${seq} msg="AUDIT ENTRY WRITTEN" user=u1 record=#9`;
const chain = async () => [
  await mk('A', 'auth-01.log', auth('2026-11-24T02:00:00.000Z')),
  await mk('P', 'app-srv.jsonl', app('2026-11-24T02:00:01.000Z')),
  await mk('D', 'db-fin.kv.log', db('2026-11-24T02:00:30.000Z')),
  await mk('U', 'audit-trail.log', aud('2026-11-24T02:00:31.000Z')),
];

describe('temporal reconstruction', () => {
  it('keeps the original timestamp text beside the normalised instant, with an uncertainty interval', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147'));
    const e = r.temporal.events.find((x) => x.id === 'EV-1147-APP#3')!;
    expect(e.tsRaw).toBe('2026-11-24T02:14:07.212Z');
    expect(e.normalized).toBe(Date.parse('2026-11-24T02:14:07.212Z'));
    expect(e.basis).toBe('utc-explicit');
    expect(e.halfWidthMs).toBeCloseTo(0.5 + NOMINAL_CLOCK_TOLERANCE_MS);
    expect(e.hi - e.lo).toBeCloseTo(2 * e.halfWidthMs);
    expect(e.evidenceName).toBe('app-srv-02.jsonl'); expect(e.line).toBe(3);
  });

  it('merges every file onto one axis in non-decreasing normalised order', async () => {
    const r = buildTruthReport(await demo('INV-2026-1152'));
    expect(new Set(r.temporal.events.map((e) => e.evidenceId)).size).toBe(4);
    for (let i = 1; i < r.temporal.events.length; i++) expect(r.temporal.events[i].normalized).toBeGreaterThanOrEqual(r.temporal.events[i - 1].normalized);
  });

  it('classifies timestamp notation and resolution', () => {
    expect(classifyTimestamp('2026-11-24T02:14:07.212Z')).toMatchObject({ basis: 'utc-explicit', resolutionMs: 1 });
    expect(classifyTimestamp('2026-11-24T02:14:07+05:30')).toMatchObject({ basis: 'offset-explicit', offsetLabel: '+05:30', resolutionMs: 1000 });
    expect(classifyTimestamp('2026-11-24 02:14:07')).toMatchObject({ basis: 'assumed-utc' });
    expect(classifyTimestamp('1700000000')).toMatchObject({ basis: 'epoch', resolutionMs: 1000 });
    expect(classifyTimestamp('Nov 24 02:14:07')).toMatchObject({ basis: 'syslog' });
  });

  it('does not claim an order for records closer than their combined uncertainty', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147'));
    const p = r.temporal.pairs.find((x) => x.rule.startsWith('authentication decision'))!;
    expect(p.deltaMs).toBe(272);
    expect(p.order).toBe('not-established');
    expect(r.temporal.issues.some((i) => i.kind === 'order-indeterminate')).toBe(true);
    expect(r.temporal.pairs.find((x) => x.rule.startsWith('login granted'))!.order).toBe('established');
  });

  it('detects an effect logged before its cause beyond uncertainty, and a consistent offset', async () => {
    const ev = [
      await mk('A', 'auth-01.log', [auth('2026-11-24T02:00:40.000Z', 'u1'), auth('2026-11-24T02:10:41.000Z', 'u2', '10.0.0.2')].join('\n')),
      await mk('P', 'app-srv.jsonl', [app('2026-11-24T02:00:10.000Z', 'u1'), app('2026-11-24T02:10:10.000Z', 'u2', '10.0.0.2', 'S2')].join('\n')),
    ];
    const r = buildTruthReport(ev);
    const v = r.temporal.issues.filter((i) => i.kind === 'causal-violation');
    expect(v.length).toBe(2); expect(v[0].impliedOffsetMs!).toBeGreaterThan(20_000);
    expect(r.temporal.issues.some((i) => i.kind === 'clock-offset')).toBe(true);
    expect(find(r, (s) => s.includes('expected causal order'))!.evaluation.category).toBe('CONTRADICTED');
  });

  it('flags growing offset as clock drift only with three or more pairs', async () => {
    const mkp = async (deltas: number[]) => [
      await mk('A', 'auth-01.log', deltas.map((_, i) => auth(`2026-11-24T0${i + 1}:00:30.000Z`, `u${i}`, `10.0.0.${i}`)).join('\n')),
      await mk('P', 'app-srv.jsonl', deltas.map((d, i) => app(new Date(Date.parse(`2026-11-24T0${i + 1}:00:30.000Z`) + d).toISOString(), `u${i}`, `10.0.0.${i}`, `S${i}`)).join('\n')),
    ];
    expect(buildTruthReport(await mkp([-5000, -15000, -30000])).temporal.issues.some((i) => i.kind === 'clock-drift')).toBe(true);
    expect(buildTruthReport(await mkp([-5000, -15000])).temporal.issues.some((i) => i.kind === 'clock-drift')).toBe(false);
  });

  it('spots a source that is a whole timezone step away', async () => {
    const ev = [await mk('A', 'auth-01.log', auth('2026-11-24T02:14:06.000Z')), await mk('P', 'app-srv.jsonl', app('2026-11-24T07:44:07.000Z'))];
    const tz = buildTruthReport(ev).temporal.issues.find((i) => i.kind === 'timezone' && i.severity === 'high');
    expect(tz).toBeTruthy(); expect(tz!.title).toMatch(/5h 30m/);
  });

  it('normalises explicit offsets and warns about files with no timezone', async () => {
    const ev = [await mk('A', 'auth-01.log', auth('2026-11-24T07:30:00+05:30')), await mk('P', 'app-srv.jsonl', app('2026-11-24 02:00:01'))];
    const r = buildTruthReport(ev);
    expect(r.temporal.events.find((e) => e.evidenceId === 'A')!.normalized).toBe(Date.parse('2026-11-24T02:00:00Z'));
    const w = r.temporal.issues.find((i) => i.kind === 'timezone' && i.evidenceIds[0] === 'P')!;
    expect(w.severity).toBe('medium'); expect(w.detail).toMatch(/\+05:30/);
  });

  it('detects out-of-order lines, sequence/time conflicts, duplicates and sequence gaps', async () => {
    const lines = [
      '2026-11-24T02:00:00Z audit-1 seq=1 msg="AUDIT ENTRY WRITTEN" user=u record=#1',
      '2026-11-24T02:05:00Z audit-1 seq=2 msg="AUDIT ENTRY WRITTEN" user=u record=#2',
      '2026-11-24T02:01:00Z audit-1 seq=3 msg="AUDIT ENTRY WRITTEN" user=u record=#3',
      '2026-11-24T02:06:00Z audit-1 seq=3 msg="AUDIT ENTRY WRITTEN" user=u record=#4',
      '2026-11-24T02:07:00Z audit-1 seq=9 msg="AUDIT ENTRY WRITTEN" user=u record=#5',
      '2026-11-24T02:07:00Z audit-1 seq=9 msg="AUDIT ENTRY WRITTEN" user=u record=#5',
    ];
    const kinds = buildTruthReport([await mk('U', 'audit-trail.log', lines.join('\n'))]).temporal.issues.map((i) => i.kind);
    for (const k of ['out-of-order', 'sequence-time', 'duplicate', 'sequence-gap'] as const) expect(kinds).toContain(k);
  });

  it('lists other-source events that fall inside a sequence gap', async () => {
    const r = buildTruthReport(await demo('INV-2026-1152'));
    const gap = r.temporal.issues.find((i) => i.kind === 'sequence-gap')!;
    expect(gap.title).toContain('22 entries');
    expect(gap.coveredEventIds).toContain('EV-1152-DB#1');
  });

  it('detects activity after a session was closed', async () => {
    const ev = [await mk('P', 'app-srv.jsonl', [JSON.stringify({ ts: '2026-11-24T02:00:00Z', user: 'u', session: 'S9', message: 'Session closed by client' })].join('\n')), await mk('D', 'db-fin.kv.log', db('2026-11-24T02:05:00Z', 'S9'))];
    expect(buildTruthReport(ev).temporal.issues.some((i) => i.kind === 'post-session')).toBe(true);
  });

  it('is deterministic and leaves the evidence untouched', async () => {
    const ev = await demo('INV-2026-1152'), snap = JSON.stringify(ev);
    const a = buildTruthReport(ev, mark('EV-1152-VPN', 'compromised')), b = buildTruthReport(ev, mark('EV-1152-VPN', 'compromised'));
    expect(JSON.stringify({ c: a.counts, t: a.temporal.issues, m: a.conclusions })).toBe(JSON.stringify({ c: b.counts, t: b.temporal.issues, m: b.conclusions }));
    expect(JSON.stringify(ev)).toBe(snap);
  });
});

describe('dependency propagation and contamination', () => {
  it('baseline: the login conflict is CONTRADICTED and says why', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147'));
    const login = find(r, (s) => s.includes("login at 02:14:06 UTC was valid"))!;
    expect(login.evaluation.category).toBe('CONTRADICTED');
    expect(login.conclusion.support.map((g) => g.evidenceIds[0])).toEqual(['EV-1147-APP']);
    expect(login.conclusion.challenges.map((g) => g.evidenceIds[0]).sort()).toEqual(['EV-1147-AUTH', 'EV-1147-NET']);
    expect(login.limitations.join(' ')).toMatch(/absence of observation/);
  });

  it('compromising the application log removes support and surfaces the other side, without touching independent facts', async () => {
    const ev = await demo('INV-2026-1147'), base = buildTruthReport(ev), r = buildTruthReport(ev, mark('EV-1147-APP', 'compromised'));
    expect(catOf(r, 'K-auth-EV-1147-AUTH#3')).toBe('UNKNOWN');
    expect(catOf(r, 'K-authrej-EV-1147-AUTH#3')).toBe('CORROBORATED');           // auth server + network agree on the rejection
    expect(catOf(base, 'K-authrej-EV-1147-AUTH#3')).toBeUndefined();            // hidden while the primary conclusion has support
    expect(r.propagation.summary.lostSupport).toBeGreaterThanOrEqual(1);
    const dbFact = find(r, (s) => s.includes('SENSITIVE RECORD ACCESSED') && s.includes('Database'))!;
    expect(dbFact.evaluation.category).toBe('OBSERVED'); expect(dbFact.impact.effect).toBe('unaffected');
  });

  it('preserves a conclusion when independent evidence still holds it up', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147'), mark('EV-1147-NET', 'compromised'));
    const login = find(r, (s) => s.includes('was valid'))!;
    expect(login.evaluation.category).toBe('CONTRADICTED');                    // the auth server still disagrees
    expect(login.impact.effect).toBe('preserved');
    expect(login.impact.preservedBy).toContain('EV-1147-AUTH');
    expect(r.propagation.summary.preserved).toBeGreaterThanOrEqual(1);
  });

  it('CORROBORATED needs independent systems: losing or doubting one source downgrades it', async () => {
    const ev = await chain(), base = buildTruthReport(ev);
    const data = find(base, (s) => s.includes('Data modified'))!;
    expect(data.evaluation.category).toBe('CORROBORATED');
    const lost = buildTruthReport(ev, mark('U', 'compromised'));
    expect(find(lost, (s) => s.includes('Data modified'))!.evaluation.category).toBe('OBSERVED');
    expect(lost.propagation.summary.downgraded).toBeGreaterThanOrEqual(1);
    const unv = buildTruthReport(ev, mark('U', 'unverified')), row = find(unv, (s) => s.includes('Data modified'))!;
    expect(row.evaluation.category).toBe('OBSERVED');                          // unverified files never corroborate
    expect(row.limitations.join(' ')).toMatch(/cannot corroborate/);
  });

  it('a modified or compromised file is excluded from every conclusion', async () => {
    const ev = await chain();
    for (const st of ['modified', 'compromised'] as const) {
      const r = buildTruthReport(ev, mark('D', st));
      for (const k of CATEGORIES) for (const row of r.matrix[k]) for (const g of [...row.evaluation.holdS, ...row.evaluation.holdC]) expect(g.evidenceIds).not.toContain('D');
      expect(r.excluded).toEqual(['D']);
      const d = find(r, (s) => s.includes('Data modified'))!;
      expect(d.evaluation.category).toBe('OBSERVED');                          // the independent audit entry still holds it up
      expect(d.evaluation.holdS.map((g) => g.evidenceIds[0])).toEqual(['U']);
      const both = buildTruthReport(ev, { ...mark('D', st), ...mark('U', st) });
      expect(find(both, (s) => s.includes('Data modified'))!.evaluation.category).toBe('UNKNOWN');   // nothing usable is left
    }
  });

  it('files that fail their reference hash are unverified by default and an analyst mark overrides', async () => {
    const ev = await demo('INV-2026-1152');
    expect(resolveTrust(ev)['EV-1152-VPN']).toMatchObject({ status: 'unverified', origin: 'auto' });
    expect(resolveTrust(ev, mark('EV-1152-VPN', 'trusted'))['EV-1152-VPN']).toMatchObject({ status: 'trusted', origin: 'analyst' });
  });

  it('hash-mismatch findings are measurements and survive any mark', async () => {
    const r = buildTruthReport(await demo('INV-2026-1152'), mark('EV-1152-VPN', 'compromised'));
    const h = find(r, (s) => s.includes('does not match its reference'))!;
    expect(h.evaluation.category).toBe('OBSERVED'); expect(h.impact.effect).toBe('unaffected');
  });

  it('recalculates the consistency and what-if engines on the remaining evidence', async () => {
    const ev = await demo('INV-2026-1152'), base = buildTruthReport(ev), r = buildTruthReport(ev, mark('EV-1152-VPN', 'compromised'));
    expect(base.recalc[0].before.contradictions).toBe(1);
    expect(r.recalc[0].after!.contradictions).toBe(0);
    expect(r.recalc[0].after!.verdict).not.toBe(r.recalc[0].before.verdict);
    expect(r.hypotheses.some((h) => h.lostSupport.some((l) => l.evidenceNames.includes('vpn-gw-1.log')))).toBe(true);
    expect(base.hypotheses.every((h) => h.lostSupport.length === 0)).toBe(true);
  });

  it('ranks each file by how many conclusions rely on it', async () => {
    const r = buildTruthReport(await demo('INV-2026-1152'));
    expect(r.radius['EV-1152-VPN'].depends).toBeGreaterThanOrEqual(2);
    expect(r.radius['EV-1152-VPN'].wouldLoseSupport).toBeGreaterThanOrEqual(1);
  });

  it('upholds the matrix invariants for every combination of marks on both demo cases', async () => {
    const statuses: (TrustStatus | null)[] = [null, 'unverified', 'modified', 'compromised'];
    for (const id of ['INV-2026-1147', 'INV-2026-1152']) {
      const ev = await demo(id), indep = independenceKey(ev);
      const combos = ev.reduce<TrustMap[]>((acc, e) => acc.flatMap((m) => statuses.map((s) => (s ? { ...m, [e.id]: { status: s, at: 0, by: 't' } } : m))), [{}]);
      for (const marks of combos) {
        const r = buildTruthReport(ev, marks);
        const seen = new Set<string>();
        for (const k of CATEGORIES) for (const row of r.matrix[k]) {
          const c = row.conclusion, e = row.evaluation;
          expect(seen.has(c.id)).toBe(false); seen.add(c.id);
          expect(e.category).toBe(k);
          for (const g of [...c.support, ...c.challenges]) { g.evidenceIds.forEach((x) => expect(ev.some((y) => y.id === x)).toBe(true)); }   // no invented evidence
          for (const g of [...e.holdS, ...e.holdC]) g.evidenceIds.forEach((x) => expect(isUsable(r.trust[x].status)).toBe(true));
          if (k === 'CONTRADICTED') expect(e.holdC.length).toBeGreaterThan(0);
          if (k === 'CORROBORATED') { expect(e.holdS.length).toBeGreaterThan(0); expect(new Set(e.holdS.flatMap((g) => g.evidenceIds).filter((x) => r.trust[x].status === 'trusted').map(indep)).size).toBeGreaterThanOrEqual(2); }
          if (k === 'OBSERVED') expect(e.holdS.length).toBeGreaterThan(0);
          if (k === 'UNKNOWN' && !c.forceUnknown) expect(e.holdS.length).toBe(0);
        }
        expect(Object.values(r.counts).reduce((a, b) => a + b, 0)).toBe(seen.size);
      }
    }
  });
});

describe('blind-spot detection', () => {
  it('reports present and missing evidence categories from the evidence actually supplied', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147')), st = Object.fromEntries(r.blind.categories.map((c) => [c.id, c.state]));
    expect(st).toMatchObject({ authentication: 'available', application: 'available', database: 'available', network_flow: 'available', endpoint: 'missing', packet_capture: 'missing', dns: 'missing', audit: 'missing', physical: 'missing', vpn: 'missing' });
  });

  it('completeness is a count of answerable questions, not a percentage guess', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147')), c = r.blind.completeness;
    expect(c.total).toBe(QUESTIONS.length); expect(c.answerable).toBe(4);
    expect(c.ratio).toBeCloseTo(4 / 10); expect(c.formula).toBe('4 answerable ÷ 10 investigative questions');
    expect(r.blind.questions.filter((q) => q.state === 'answerable').map((q) => q.id).sort()).toEqual(['q-app', 'q-auth', 'q-data', 'q-path']);
  });

  it('explains what cannot be established and what would help, ranking by open findings', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147')), ep = r.blind.spots.find((s) => s.id === 'endpoint')!;
    expect(ep.cannotEstablish.join(' ')).toMatch(/process/); expect(ep.wouldHelp[0]).toMatch(/EDR|Sysmon|auditd/);
    expect(ep.impact.level).toBe('high'); expect(ep.affectedFindings.length).toBeGreaterThan(0);
    expect(r.blind.spots.find((s) => s.id === 'dns')!.impact.level).not.toBe('high');
    expect(r.blind.spots[0].impact.level).toBe('high');
  });

  it('shows missing categories as UNKNOWN conclusions, and hides them once the evidence exists', async () => {
    const ev = await demo('INV-2026-1147'), r = buildTruthReport(ev);
    expect(catOf(r, 'K-cov-endpoint')).toBe('UNKNOWN'); expect(catOf(r, 'K-cov-database')).toBeUndefined();
    const dns = await mk('N', 'dns-resolver.log', '2026-11-24T02:14:00Z resolver-1 qtype=A name=example.org rcode=NOERROR client=10.4.22.81');
    const r2 = buildTruthReport([...ev, { ...dns, invId: 'INV-2026-1147' }]);
    expect(r2.blind.categories.find((c) => c.id === 'dns')!.state).toBe('available');
    expect(catOf(r2, 'K-cov-dns')).toBeUndefined();
    expect(r2.blind.completeness.answerable).toBe(5);
  });

  it('a compromised category stops counting and is reported as unusable, not missing', async () => {
    const r = buildTruthReport(await demo('INV-2026-1147'), mark('EV-1147-DB', 'compromised'));
    expect(r.blind.categories.find((c) => c.id === 'database')!.state).toBe('unusable');
    expect(r.blind.spots.find((s) => s.id === 'database')!.state).toBe('unusable');
    expect(r.blind.completeness.answerable).toBe(3);
    expect(catOf(r, 'K-cov-database')).toBe('UNKNOWN');
  });

  it('a source with no records in the incident window cannot answer for it', async () => {
    const ev = await demo('INV-2026-1147');
    const badge = await mk('B', 'access-control.csv', 'ts,reader,badge,user,door,result\n2026-10-01T09:00:00Z,r1,#1,someone,Door 1,BADGE ACCEPTED');
    const r = buildTruthReport([...ev, { ...badge, invId: 'INV-2026-1147' }]);
    expect(r.blind.categories.find((c) => c.id === 'physical')!.state).toBe('available');
    expect(r.blind.questions.find((q) => q.id === 'q-presence')!.state).toBe('out-of-window');
    expect(r.blind.completeness.answerable).toBe(4);
  });

  it('reports a case with a packet capture and endpoint telemetry as better covered, never complete by default', async () => {
    const ev = [...(await chain()), await mk('X', 'edr-sysmon.log', '2026-11-24T02:00:02Z host-1 process_create image=a.exe commandline=a user=u1'), await mk('Y', 'capture.pcap.txt', '2026-11-24T02:00:02Z tcpdump 10.0.0.1 > 10.0.0.9 tcp flags [PSH, ACK] ack=12')];
    const r = buildTruthReport(ev);
    expect(r.blind.categories.find((c) => c.id === 'endpoint')!.state).toBe('available');
    expect(r.blind.categories.find((c) => c.id === 'packet_capture')!.state).toBe('available');
    expect(r.blind.completeness.answerable).toBeLessThan(r.blind.completeness.total);
  });
});

describe('truth matrix', () => {
  it('uses only the four categories and gives every conclusion a statement, basis and limitations array', async () => {
    const r = buildTruthReport(await demo('INV-2026-1152'));
    expect(Object.keys(r.matrix).sort()).toEqual([...CATEGORIES].sort());
    for (const k of CATEGORIES) for (const row of r.matrix[k]) { expect(row.conclusion.statement.length).toBeGreaterThan(5); expect(['observed', 'inferred', 'simulated']).toContain(row.conclusion.basis); expect(Array.isArray(row.limitations)).toBe(true); }
  });

  it('refuses to turn a tamper signal into certainty: the audit gap is UNKNOWN, and the sequence gap is OBSERVED', async () => {
    const r = buildTruthReport(await demo('INV-2026-1152'));
    const audit = find(r, (s) => s.includes('No audit entry was ever written'))!;
    expect(audit.evaluation.category).toBe('UNKNOWN'); expect(audit.limitations[0]).toMatch(/may never have been written, or may have been deleted/);
    expect(find(r, (s) => s.includes('22 entries missing'))!.evaluation.category).toBe('OBSERVED');
  });

  it('every cited event id exists in the evidence', async () => {
    for (const id of ['INV-2026-1147', 'INV-2026-1152', 'INV-2026-1160']) {
      const ev = await demo(id), ids = new Set(ev.flatMap((e) => e.events.map((x) => x.id)));
      const r = buildTruthReport(ev);
      for (const c of r.conclusions) for (const g of [...c.support, ...c.challenges]) g.eventIds.forEach((x) => expect(ids.has(x)).toBe(true));
    }
  });
});
