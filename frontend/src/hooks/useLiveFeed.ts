import { useEffect, useRef, useState } from 'react';

export interface FeedItem { id: number; at: number; src: string; text: string; level: 'info' | 'warn' | 'alert'; invId: string }
const POOL: Omit<FeedItem, 'id' | 'at'>[] = [
  { src: 'Authentication Server', text: 'LOGIN REJECTED user=j.mercer (totp_invalid)', level: 'warn', invId: 'INV-2026-1147' },
  { src: 'Application Server', text: 'LOGIN SUCCESSFUL user=j.mercer session=S-7f3a', level: 'info', invId: 'INV-2026-1147' },
  { src: 'Network Monitor', text: 'NO ACTIVE SESSION src=10.4.22.81', level: 'warn', invId: 'INV-2026-1147' },
  { src: 'Database', text: 'SENSITIVE RECORD ACCESSED #4471', level: 'alert', invId: 'INV-2026-1147' },
  { src: 'Audit Trail', text: 'Sequence gap detected 1180 → 1203', level: 'alert', invId: 'INV-2026-1152' },
  { src: 'VPN Gateway', text: 'LOG ROTATED EARLY (scheduled 03:00)', level: 'alert', invId: 'INV-2026-1152' },
  { src: 'Ledger', text: 'PAYMENT BATCH POSTED B-8842', level: 'info', invId: 'INV-2026-1160' },
  { src: 'Audit Trail', text: 'AUDIT ENTRY WRITTEN seq=7711', level: 'info', invId: 'INV-2026-1160' },
];
const rnd = (n: number) => Math.floor(Math.random() * n);

/** DEMO: a simulated activity stream (no backend). Counts per tick drive the chart. */
export function useLiveFeed(enabled: boolean, paused: boolean) {
  const [series, setSeries] = useState<number[]>(() => Array.from({ length: 40 }, (_, i) => 3 + Math.round(2 + 2 * Math.sin(i / 3) + (i * 7 % 5) / 2)));
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const id = useRef(1);
  useEffect(() => {
    if (!enabled || paused) return;
    const iv = setInterval(() => {
      const n = 1 + rnd(4);
      setSeries((s) => [...s.slice(1), 3 + n + rnd(4)]);
      setFeed((f) => [...Array.from({ length: Math.min(n, 2) }, () => ({ ...POOL[rnd(POOL.length)], id: id.current++, at: Date.now() })), ...f].slice(0, 8));
    }, 2200);
    return () => clearInterval(iv);
  }, [enabled, paused]);
  return { series, feed };
}
