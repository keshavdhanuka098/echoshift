import { useEffect, useState } from 'react';
import { SHA256_ABC, sha256Hex } from '../lib/engine';

export type TaskStatus = 'pending' | 'ok' | 'warn' | 'fail';

interface TaskDef { id: string; critical: boolean; run: () => Promise<unknown> }

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<void>((r) => setTimeout(r, ms))]);

export const TASKS: TaskDef[] = [
  {
    id: 'secure-context', critical: false,
    run: async () => {
      if (!window.isSecureContext || !crypto?.subtle) throw new Error('Insecure context: integrity checks degraded');
      localStorage.setItem('echoshift:probe', '1');
      localStorage.removeItem('echoshift:probe');
    },
  },
  { id: 'engine', critical: true, run: () => import('../lib/engine') },
  {
    id: 'sha256-selftest', critical: false,
    run: async () => {
      if ((await sha256Hex('abc')) !== SHA256_ABC) throw new Error('SHA-256 self-test failed');
    },
  },
  {
    id: 'workspace-modules', critical: true,
    run: () => Promise.all([
      withTimeout(document.fonts.ready, 2500),
      import('../pages/Landing'),
      import('../pages/Workspace'),
    ]),
  },
  { id: 'first-frame', critical: false, run: () => new Promise<void>((r) => requestAnimationFrame(() => r())) },
];

export interface Boot {
  statuses: TaskStatus[];
  ready: boolean;
  failed: boolean;
  warnings: string[];
  failure: string;
}

export function useBootstrap(): Boot {
  const [statuses, setStatuses] = useState<TaskStatus[]>(() => TASKS.map(() => 'pending'));
  const [notes, setNotes] = useState<string[]>(() => TASKS.map(() => ''));

  useEffect(() => {
    let cancelled = false;
    TASKS.forEach((task, i) => {
      Promise.resolve()
        .then(task.run)
        .then(
          () => ({ s: 'ok' as TaskStatus, n: '' }),
          (e: unknown) => ({ s: (task.critical ? 'fail' : 'warn') as TaskStatus, n: e instanceof Error ? e.message : String(e) }),
        )
        .then(({ s, n }) => {
          if (cancelled) return;
          setStatuses((p) => p.map((v, k) => (k === i ? s : v)));
          setNotes((p) => p.map((v, k) => (k === i ? n : v)));
        });
    });
    return () => { cancelled = true; };
  }, []);

  const failed = statuses.includes('fail');
  const ready = !failed && statuses.every((s) => s !== 'pending');
  const warnings = notes.filter(Boolean);
  const failure = notes[statuses.indexOf('fail')] ?? '';

  useEffect(() => {
    if (ready && warnings.length) console.warn('[ECHOSHIFT] startup warnings:', warnings);
  }, [ready, warnings.length]);

  return { statuses, ready, failed, warnings, failure };
}
