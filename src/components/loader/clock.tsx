import { createContext, useContext, useEffect, useRef } from 'react';

export interface Frame { t: number; dt: number }
type Listener = (f: Frame) => void;

export class FrameClock {
  t = 0;
  private subs = new Set<Listener>();
  private raf = 0;
  private origin = 0;
  private last = 0;
  private skipped = 0;

  start() {
    this.stop();
    this.origin = performance.now();
    this.last = this.origin;
    this.skipped = 0;
    this.t = 0;
    const tick = () => {
      this.raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(64, now - this.last);
      this.last = now;
      this.t = Math.max(0, now - this.origin + this.skipped);
      const frame: Frame = { t: this.t, dt };
      this.subs.forEach((s) => s(frame));
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  jump(to: number) {
    if (to > this.t) this.skipped += to - this.t;
  }

  subscribe(fn: Listener) {
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  }
}

export const ClockContext = createContext<FrameClock | null>(null);

export function useFrame(cb: (f: Frame) => void) {
  const clock = useContext(ClockContext);
  const latest = useRef(cb);
  latest.current = cb;
  useEffect(() => (clock ? clock.subscribe((f) => latest.current(f)) : undefined), [clock]);
}
