export const DURATION = 7000;
export const READY_HOLD = 1700;
export const EXIT_MS = 1100;
export const EXIT_MS_REDUCED = 350;

export type StageKind = 'system' | 'preview';
export interface Stage { label: string; kind: StageKind }

export const STAGES: Stage[] = [
  { label: 'Initializing forensic environment', kind: 'system' },
  { label: 'Loading investigation modules', kind: 'system' },
  { label: 'Scanning surveillance footage', kind: 'preview' },
  { label: 'Analyzing fingerprint patterns', kind: 'preview' },
  { label: 'Indexing digital evidence', kind: 'preview' },
  { label: 'Synchronizing forensic workspace', kind: 'system' },
  { label: 'Preparing investigation dashboard', kind: 'system' },
];

export const TASK_LABELS = ['Secure context', 'Correlation engine', 'Integrity self-test', 'Workspace modules', 'Render pipeline'];

export const stageAt = (t: number) => Math.min(STAGES.length - 1, Math.max(0, Math.floor(t / 1000)));
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (v: number) => { const x = clamp01(v); return x * x * (3 - 2 * x); };

export interface CheckItem { label: string; at: number; needs: number[]; preview: boolean }
export const CHECKLIST: CheckItem[] = [
  { label: 'Initializing modules', at: 1600, needs: [0, 1], preview: false },
  { label: 'Loading forensic engine', at: 3200, needs: [2], preview: false },
  { label: 'Indexing evidence', at: 5200, needs: [], preview: true },
  { label: 'Preparing dashboard', at: DURATION, needs: [3, 4], preview: false },
];

export interface LogLine { at: number; tag: 'sys' | 'sim'; text: string; needs?: number }
export const LOG: LogLine[] = [
  { at: 150, tag: 'sys', text: 'mount forensic environment' },
  { at: 900, tag: 'sys', text: 'secure context + storage', needs: 0 },
  { at: 1700, tag: 'sys', text: 'correlation engine module', needs: 1 },
  { at: 2500, tag: 'sys', text: 'sha-256 self-test', needs: 2 },
  { at: 3100, tag: 'sim', text: 'surveillance preview CAM-04' },
  { at: 3900, tag: 'sim', text: 'fingerprint ridge preview' },
  { at: 4700, tag: 'sim', text: 'evidence index preview' },
  { at: 5500, tag: 'sys', text: 'workspace modules + fonts', needs: 3 },
  { at: 6300, tag: 'sys', text: 'first render frame', needs: 4 },
];

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const stamp = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
