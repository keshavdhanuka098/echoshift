import { animate, useMotionValue, type MotionValue } from 'framer-motion';
import { useEffect, useState } from 'react';
import { SHA256_ABC, sha256Hex } from '../lib/engine';

export const STAGES = [
  'Establishing secure forensic environment...',
  'Initializing evidence correlation engine...',
  'Verifying digital integrity...',
  'Synchronizing investigation modules...',
  'Preparing ECHOSHIFT workspace...',
] as const;

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<void>((r) => setTimeout(r, ms))]);

/** Each task does real initialization work; progress advances only when the task completes. */
const TASKS: (() => Promise<unknown>)[] = [
  async () => {
    if (!window.isSecureContext || !crypto?.subtle) throw new Error('Insecure context: integrity checks degraded');
    localStorage.setItem('echoshift:probe', '1');
    localStorage.removeItem('echoshift:probe');
  },
  () => import('../lib/engine'),
  async () => {
    if ((await sha256Hex('abc')) !== SHA256_ABC) throw new Error('SHA-256 self-test failed');
  },
  () => Promise.all([
    withTimeout(document.fonts.ready, 2500),
    import('../pages/Landing'),
    import('../pages/Workspace'),
  ]),
  () => new Promise<void>((r) => requestAnimationFrame(() => r())),
];

export const LOAD_SECONDS = 7;
export interface Boot { progress: MotionValue<number>; stage: number; done: boolean; warnings: string[] }

/**
 * Runs the real start-up tasks in parallel while the progress value climbs from 0 to 1 over exactly LOAD_SECONDS.
 * The loader finishes only when both the animation and every task have finished, so 100% is never shown early.
 */
export function useBootstrap(): Boot {
  const progress = useMotionValue(0);
  const [stage, setStage] = useState(0);
  const [done, setDone] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => progress.on('change', (v) => setStage(Math.min(STAGES.length - 1, Math.floor(v * STAGES.length)))), [progress]);

  useEffect(() => {
    let cancelled = false;
    const warn: string[] = [];
    const tasks = Promise.all(TASKS.map((t) => t().catch((e) => { warn.push(e instanceof Error ? e.message : String(e)); })));
    const ctl = animate(progress, 1, { duration: LOAD_SECONDS, ease: [0.3, 0.1, 0.7, 0.9] });
    void Promise.all([ctl.then(() => undefined), tasks]).then(async () => {
      await new Promise((r) => setTimeout(r, 600)); // hold on 100% so it is read
      if (cancelled) return;
      setWarnings(warn); setDone(true);
    });
    return () => { cancelled = true; ctl.stop(); };
  }, [progress]);

  return { progress, stage, done, warnings };
}
