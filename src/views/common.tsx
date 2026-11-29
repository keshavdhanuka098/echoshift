import { AlertTriangle, Briefcase, Diamond, FileSearch, ShieldAlert, Circle, CircleDashed } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Analysis, Cluster } from '../lib/forensics/consistency';
import type { TLType } from '../lib/forensics/timeline';
import type { Confirmation, EvidenceItem, Investigation } from '../lib/forensics/types';
import { go } from '../hooks/useWorkspaceRoute';
import { EmptyState, Btn, Select, cx } from '../components/dash/kit';
import { useAnalysis, useWS, type WSState } from '../store/workspace';

export interface CaseCtx { s: WSState; inv: Investigation | null; ev: EvidenceItem[]; analysis: Analysis; cfs: Confirmation[] }
export function useCase(): CaseCtx {
  const s = useWS();
  const inv = s.investigations.find((i) => i.id === s.activeId) ?? null;
  const analysis = useAnalysis(inv?.id ?? null);
  return { s, inv, ev: s.evidence.filter((e) => e.invId === inv?.id), analysis, cfs: s.confirmations.filter((c) => c.invId === inv?.id) };
}

export const NoCase = () => (
  <EmptyState icon={<Briefcase size={22} />} title="No investigation selected" body="Create or open an investigation to use this view."
    action={<Btn variant="primary" onClick={() => go('investigations')}>Go to Investigations</Btn>} />
);
export const NoEvidence = ({ what }: { what: string }) => (
  <EmptyState icon={<FileSearch size={22} />} title="No evidence in this investigation" body={`${what} is built from evidence. Upload log files from at least two systems that cover the same period.`}
    action={<Btn variant="primary" onClick={() => go('evidence')}>Add evidence</Btn>} />
);
export const NoComparable = () => (
  <EmptyState icon={<AlertTriangle size={22} />} title="Nothing to cross-check yet"
    body="No activity appears in two or more independent sources. Add logs from other systems (authentication, network, database…) that cover the same users or IP addresses and time period."
    action={<Btn variant="primary" onClick={() => go('evidence')}>Add evidence</Btn>} />
);

export function ClusterPicker({ analysis, value, onChange }: { analysis: Analysis; value: string; onChange: (id: string) => void }) {
  if (analysis.clusters.length < 2) return null;
  return (
    <div className="w-full max-w-xs">
      <Select label="Activity cluster" value={value} onChange={(e) => onChange(e.target.value)}>
        {analysis.clusters.map((c) => <option key={c.id} value={c.id}>{c.subject} · {c.contradictions.length} conflict(s)</option>)}
      </Select>
    </div>
  );
}
export const pickCluster = (a: Analysis, id: string): Cluster | undefined => a.clusters.find((c) => c.id === id) ?? a.clusters[0];

/** Glyph per timeline type. Shape differs, so the distinction does not rely on colour alone. */
export function TLGlyph({ type, size = 16 }: { type: TLType; size?: number }) {
  if (type === 'observed') return <Circle size={size} className="fill-cyan-echo text-cyan-echo" aria-label="Observed" />;
  if (type === 'inferred') return <Diamond size={size} className="fill-violet-echo/60 text-violet-echo" aria-label="Inferred" />;
  if (type === 'missing') return <CircleDashed size={size} className="text-amber-400" aria-label="Missing" />;
  return <ShieldAlert size={size} className="text-rose-400" aria-label="Confirmed manipulation" />;
}
export const TL_COLOR: Record<TLType, string> = { observed: '#E5EAF0', inferred: '#7C94AF', missing: '#E6A23C', confirmed: '#E05252' };

export const Stat = ({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) => (
  <div><p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">{label}</p><p className={cx('mt-1 text-xl font-semibold text-white', tone)}>{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>
);

import { Database, DoorOpen, Globe, KeyRound, Radar, ScrollText, Server, HelpCircle } from 'lucide-react';
import type { SourceKind } from '../lib/forensics/types';
const ICONS: Record<SourceKind, typeof Server> = { application: Server, authentication: KeyRound, network: Radar, database: Database, audit: ScrollText, access_control: DoorOpen, vpn: Globe, unknown: HelpCircle };
export function SourceIcon({ kind, size = 18, className }: { kind: SourceKind; size?: number; className?: string }) {
  const I = ICONS[kind];
  return <I size={size} className={className} aria-hidden />;
}
