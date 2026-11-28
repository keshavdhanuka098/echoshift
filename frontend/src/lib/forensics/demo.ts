/** DEMO DATA. Simulated cases used where no backend exists. Logs are raw text parsed by the same ingestion path as uploads. */
import type { Confirmation, EvidenceItem, Investigation } from './types';
import { ingestText, sha256Text } from './parser';

const D = (s: string) => Date.parse(s);

export const DEMO_INVESTIGATIONS: Investigation[] = [
  {
    id: 'INV-2026-1147', title: 'Contradictory login: Finance Portal', severity: 'high', status: 'in_review', owner: 'A. Rao', isDemo: true,
    description: 'Application server reports a successful login for j.mercer while the authentication server rejected the same attempt, the network monitor saw no session, and the database recorded a sensitive record read.',
    createdAt: D('2026-11-24T04:02:00Z'), updatedAt: D('2026-11-25T09:30:00Z'), tags: ['auth', 'finance', 'consistency'], notes: '',
  },
  {
    id: 'INV-2026-1152', title: 'Early log rotation: Finance DB record #4471', severity: 'critical', status: 'escalated', owner: 'M. Okafor', isDemo: true,
    description: 'Record #4471 amount changed 10x outside business hours. Audit trail has a sequence gap, VPN logs rotated 18 minutes before schedule, and the VPN log does not match its SIEM reference hash.',
    createdAt: D('2026-11-24T06:10:00Z'), updatedAt: D('2026-11-26T11:05:00Z'), tags: ['tamper', 'finance', 'insider-risk'], notes: '',
  },
  {
    id: 'INV-2026-1160', title: 'Duplicate payment batch posting', severity: 'medium', status: 'open', owner: 'S. Iyer', isDemo: true,
    description: 'Two payment batches posted four seconds apart. Checking whether ledger and audit trail agree on what was written.',
    createdAt: D('2026-11-25T22:20:00Z'), updatedAt: D('2026-11-26T07:45:00Z'), tags: ['payments', 'ledger'], notes: '',
  },
  {
    id: 'INV-2026-1131', title: 'Badge vs VPN presence mismatch (resolved)', severity: 'low', status: 'closed', owner: 'A. Rao', isDemo: true,
    description: 'Badge reader and VPN gateway disagreed on a contractor\'s presence. Closed as a clock-offset artefact after the reader was found 4 minutes slow.',
    createdAt: D('2026-11-12T09:00:00Z'), updatedAt: D('2026-11-14T15:10:00Z'), tags: ['physical', 'resolved'], notes: '',
  },
];

export interface DemoFile { id: string; name: string; text: string; ref?: 'match' | 'mismatch' }

export const FILES: Record<string, DemoFile[]> = {
  'INV-2026-1147': [
    {
      id: 'EV-1147-APP', name: 'app-srv-02.jsonl', ref: 'match', text: [
        '{"ts":"2026-11-24T02:13:58.004Z","host":"app-srv-02","service":"finance-portal","level":"INFO","event":"health.check","message":"Health check passed"}',
        '{"ts":"2026-11-24T02:14:05.871Z","host":"app-srv-02","service":"finance-portal","level":"INFO","event":"auth.attempt","user":"j.mercer","ip":"10.4.22.81","session":"S-7f3a","message":"Login attempt received"}',
        '{"ts":"2026-11-24T02:14:07.212Z","host":"app-srv-02","service":"finance-portal","level":"INFO","event":"auth.result","user":"j.mercer","ip":"10.4.22.81","session":"S-7f3a","message":"LOGIN SUCCESSFUL"}',
        '{"ts":"2026-11-24T02:14:07.980Z","host":"app-srv-02","service":"finance-portal","level":"INFO","event":"token.issued","user":"j.mercer","ip":"10.4.22.81","session":"S-7f3a","message":"Session token issued, ttl=8h"}',
        '{"ts":"2026-11-24T02:15:29.700Z","host":"app-srv-02","service":"finance-portal","level":"INFO","event":"report.open","user":"j.mercer","ip":"10.4.22.81","session":"S-7f3a","message":"Opened report FIN-Q3-Payroll"}',
        '{"ts":"2026-11-24T02:16:12.330Z","host":"app-srv-02","service":"finance-portal","level":"INFO","event":"session.end","user":"j.mercer","session":"S-7f3a","message":"Session closed by client"}',
        '{"ts":"2026-11-24T02:31:00.000Z","host":"app-srv-02","service":"finance-portal","level":"INFO","event":"health.check","message":"Health check passed"}',
      ].join('\n'),
    },
    {
      id: 'EV-1147-AUTH', name: 'auth-01.log', ref: 'match', text: [
        '2026-11-24T02:10:12.118Z auth-01 authd[2210]: user=k.osei src=10.4.31.17 method=password+totp result="LOGIN ACCEPTED" attempt=1',
        '2026-11-24T02:13:40.502Z auth-01 authd[2210]: user=svc_portal src=10.4.10.5 method=key result="LOGIN ACCEPTED" attempt=1',
        '2026-11-24T02:14:06.940Z auth-01 authd[2210]: user=j.mercer src=10.4.22.81 method=password+totp result="LOGIN REJECTED" reason=totp_invalid attempt=1',
        '2026-11-24T02:20:31.007Z auth-01 authd[2210]: user=k.osei src=10.4.31.17 method=password+totp result="LOGIN ACCEPTED" attempt=1',
      ].join('\n'),
    },
    {
      id: 'EV-1147-NET', name: 'netmon-edge1.csv', ref: 'match', text: [
        'ts,sensor,src_ip,dst_ip,dst_port,state,window_end,note',
        '2026-11-24T02:12:00Z,nm-edge-1,10.4.22.81,10.4.10.5,443,NO ACTIVE SESSION,2026-11-24T02:14:00Z,flow table empty for client',
        '2026-11-24T02:14:00Z,nm-edge-1,10.4.22.81,10.4.10.5,443,NO ACTIVE SESSION,2026-11-24T02:16:00Z,flow table empty for client',
        '2026-11-24T02:16:00Z,nm-edge-1,10.4.22.81,10.4.10.5,443,NO ACTIVE SESSION,2026-11-24T02:18:00Z,flow table empty for client',
      ].join('\n'),
    },
    {
      id: 'EV-1147-DB', name: 'db-fin-01.kv.log', ref: 'match', text: [
        '2026-11-24T02:00:02.771Z db-fin-01 audit_level=INFO principal=svc_reporting client_ip=10.4.12.9 action=SELECT record=#1002 classification=INTERNAL msg="RECORD READ"',
        '2026-11-24T02:15:30.418Z db-fin-01 audit_level=INFO principal=svc_portal app_user=j.mercer session=S-7f3a client_ip=10.4.10.5 action=SELECT record=#4471 classification=SENSITIVE msg="SENSITIVE RECORD ACCESSED"',
        '2026-11-24T02:40:11.093Z db-fin-01 audit_level=INFO principal=svc_reporting client_ip=10.4.12.9 action=SELECT record=#1003 classification=INTERNAL msg="RECORD READ"',
      ].join('\n'),
    },
  ],
  'INV-2026-1152': [
    {
      id: 'EV-1152-ACC', name: 'access-control.csv', ref: 'match', text: [
        'ts,reader,badge,user,door,result',
        '2026-11-24T01:58:20Z,reader-3A,#1104,t.nakamura,Door 3A,BADGE ACCEPTED',
        '2026-11-24T02:14:07Z,reader-3B,#2291,e.lindqvist,Door 3B,BADGE ACCEPTED',
      ].join('\n'),
    },
    {
      id: 'EV-1152-VPN', name: 'vpn-gw-1.log', ref: 'mismatch', text: [
        '2026-11-24T02:09:41Z vpn-gw-1 vpnd[881]: user=e.lindqvist src=203.0.113.58 device=UNREGISTERED-9c1e msg="VPN SESSION OPENED"',
        '2026-11-24T02:41:02Z vpn-gw-1 vpnd[881]: user=e.lindqvist src=203.0.113.58 device=UNREGISTERED-9c1e msg="VPN session terminated"',
        '2026-11-24T02:41:02Z vpn-gw-1 logrotate[12]: msg="LOG ROTATED EARLY" scheduled=03:00',
      ].join('\n'),
    },
    {
      id: 'EV-1152-DB', name: 'finance-db.log', ref: 'match', text: [
        '2026-11-24T02:15:30.115Z db-fin-01 seq=5521 user=e.lindqvist client_ip=10.4.40.22 action=UPDATE record=#4471 field=amount old=18400 new=184000 msg="RECORD MODIFIED"',
        '2026-11-24T02:22:09.640Z db-fin-01 seq=5522 user=t.nakamura client_ip=10.4.40.30 action=SELECT record=#1090 msg="RECORD READ"',
      ].join('\n'),
    },
    {
      id: 'EV-1152-AUD', name: 'audit-trail.log', ref: 'match', text: [
        '2026-11-24T02:14:50.000Z audit-01 seq=1180 msg="AUDIT ENTRY WRITTEN" user=t.nakamura record=#1088',
        '2026-11-24T02:16:20.000Z audit-01 seq=1203 msg="AUDIT ENTRY WRITTEN" user=t.nakamura record=#1090',
      ].join('\n'),
    },
  ],
  'INV-2026-1160': [
    {
      id: 'EV-1160-LED', name: 'payments-ledger.jsonl', ref: 'match', text: [
        '{"ts":"2026-11-25T22:00:03.100Z","host":"ledger-01","user":"svc_batch","batch":"B-8841","message":"PAYMENT BATCH POSTED"}',
        '{"ts":"2026-11-25T22:00:07.420Z","host":"ledger-01","user":"svc_batch","batch":"B-8842","message":"PAYMENT BATCH POSTED"}',
      ].join('\n'),
    },
    {
      id: 'EV-1160-AUD', name: 'audit-trail.log', ref: 'match', text: [
        '2026-11-25T22:00:03.400Z audit-01 seq=7710 msg="AUDIT ENTRY WRITTEN" user=svc_batch batch=B-8841',
        '2026-11-25T22:00:07.800Z audit-01 seq=7711 msg="AUDIT ENTRY WRITTEN" user=svc_batch batch=B-8842',
      ].join('\n'),
    },
  ],
  'INV-2026-1131': [
    {
      id: 'EV-1131-ACC', name: 'access-control.csv', ref: 'match', text: [
        'ts,reader,badge,user,door,result',
        '2026-11-12T08:50:10Z,reader-1A,#3310,c.dube,Door 1A,BADGE ACCEPTED',
      ].join('\n'),
    },
    {
      id: 'EV-1131-VPN', name: 'vpn-gw-1.log', ref: 'match', text: [
        '2026-11-12T08:54:30Z vpn-gw-1 vpnd[881]: user=c.dube src=198.51.100.7 device=LT-2210 msg="VPN SESSION OPENED"',
      ].join('\n'),
    },
  ],
};

export const DEMO_CONFIRMATIONS: Confirmation[] = [
  {
    id: 'CF-1152-1', invId: 'INV-2026-1152', title: 'Audit trail truncated around record #4471 edit',
    note: 'Audit sequence jumps 1180 → 1203 across the 02:15:30 edit; no entry exists for the change. VPN log does not match SIEM reference hash and was rotated 18 minutes ahead of schedule.',
    evidenceIds: ['EV-1152-AUD', 'EV-1152-VPN'], ts: D('2026-11-24T02:15:30Z'), by: 'M. Okafor (demo)', at: D('2026-11-26T11:00:00Z'), isDemo: true,
  },
];

export const FAKE_REF = '9f2c1d0e7a4b8c35e6f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f7';

export async function buildDemoEvidence(): Promise<EvidenceItem[]> {
  const out: EvidenceItem[] = [];
  for (const [invId, files] of Object.entries(FILES)) {
    for (const f of files) {
      const ref = f.ref === 'match' ? await sha256Text(f.text) : f.ref === 'mismatch' ? FAKE_REF : undefined;
      const inv = DEMO_INVESTIGATIONS.find((i) => i.id === invId)!;
      out.push(await ingestText({
        id: f.id, invId, name: f.name, text: f.text, referenceSha256: ref, uploadedBy: 'demo-seed', isDemo: true,
        refYear: 2026, now: inv.createdAt + 3_600_000,
      }));
    }
  }
  return out;
}
