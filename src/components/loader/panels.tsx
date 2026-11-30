import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Boot, TaskStatus } from '../../hooks/useBootstrap';
import { useFrame } from './clock';
import { CHECKLIST, LOG, TASK_LABELS, smooth } from './timeline';

type ItemState = 'pending' | 'active' | 'done' | 'warn' | 'fail';

function Mark({ s }: { s: ItemState }) {
  if (s === 'done') return <svg viewBox="0 0 16 16" className="ldr-ico ok" aria-hidden><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (s === 'warn') return <svg viewBox="0 0 16 16" className="ldr-ico warn" aria-hidden><path d="M8 3.5v5.5M8 11.6v.4" fill="none" strokeWidth="1.9" strokeLinecap="round" /></svg>;
  if (s === 'fail') return <svg viewBox="0 0 16 16" className="ldr-ico fail" aria-hidden><path d="M4 4l8 8M12 4l-8 8" fill="none" strokeWidth="1.9" strokeLinecap="round" /></svg>;
  if (s === 'active') return <i className="ldr-ring" aria-hidden />;
  return <i className="ldr-ring idle" aria-hidden />;
}

export function ChecklistPanel({ boot }: { boot: Boot }) {
  const [st, setSt] = useState<ItemState[]>(() => CHECKLIST.map((_, i) => (i === 0 ? 'active' : 'pending')));
  const live = useRef(boot);
  live.current = boot;
  useFrame(({ t }) => {
    const s = live.current.statuses;
    let activeSet = false;
    const next = CHECKLIST.map((it): ItemState => {
      if (t >= it.at && it.needs.every((n) => s[n] !== 'pending')) {
        if (it.needs.some((n) => s[n] === 'fail')) return 'fail';
        if (it.needs.some((n) => s[n] === 'warn')) return 'warn';
        return 'done';
      }
      if (!activeSet) { activeSet = true; return 'active'; }
      return 'pending';
    });
    setSt((prev) => (prev.every((v, i) => v === next[i]) ? prev : next));
  });
  return (
    <section className="ldr-panel ldr-check" style={{ '--d': '0.35s' } as CSSProperties} aria-label="Startup checklist">
      <header className="ldr-ph"><i className="ldr-pdot" />Forensic analysis</header>
      <ul>
        {CHECKLIST.map((it, i) => (
          <li key={it.label} data-s={st[i]}>
            <Mark s={st[i]} /><span>{it.label}{st[i] === 'active' ? '...' : ''}</span>{it.preview && <em>sim</em>}
          </li>
        ))}
      </ul>
    </section>
  );
}

const suffix = (s: TaskStatus | undefined) => (s === 'ok' ? ' ok' : s === 'warn' ? ' degraded' : s === 'fail' ? ' failed' : ' ...');

export function TerminalPanel({ boot }: { boot: Boot }) {
  const [rows, setRows] = useState<{ key: string; tag: string; text: string; s: string }[]>([]);
  const live = useRef(boot);
  live.current = boot;
  const lastKey = useRef('');
  useFrame(({ t }) => {
    const s = live.current.statuses;
    const view = LOG.filter((l) => t >= l.at).map((l, i) => {
      const st = l.needs === undefined ? 'ok' : s[l.needs];
      return { key: `${i}${st}`, tag: l.tag, text: `${l.text}${l.needs === undefined ? '' : suffix(st)}`, s: l.tag === 'sim' ? 'sim' : st };
    }).slice(-6);
    const key = view.map((v) => v.key).join('|');
    if (key !== lastKey.current) { lastKey.current = key; setRows(view); }
  });
  return (
    <section className="ldr-panel ldr-term" style={{ '--d': '0.85s' } as CSSProperties} aria-label="Startup log">
      <header className="ldr-ph"><i className="ldr-pdot" />Startup log</header>
      <ol>
        {rows.map((r) => <li key={r.key} data-s={r.s}><b>[{r.tag}]</b> {r.text}</li>)}
        <li className="cur" aria-hidden>_</li>
      </ol>
    </section>
  );
}

const FILES = ['access.log', 'cctv_cam04.mp4', 'img_0412.jpg'];

export function EvidencePanel() {
  const root = useRef<HTMLElement>(null);
  const count = useRef<HTMLElement>(null);
  const shown = useRef(-1);
  useFrame(({ t }) => {
    const el = root.current;
    if (!el) return;
    const open = smooth((t - 3800) / 900);
    const idx = smooth((t - 3900) / 2600);
    el.style.setProperty('--open', open.toFixed(3));
    el.style.setProperty('--idx', idx.toFixed(3));
    const n = Math.round(128 * idx);
    if (count.current && shown.current !== n) { shown.current = n; count.current.textContent = String(n).padStart(3, '0'); }
  });
  return (
    <section ref={root} className="ldr-panel ldr-ev" style={{ '--d': '0.95s', '--open': 0, '--idx': 0 } as CSSProperties} aria-label="Evidence index preview">
      <header className="ldr-ph"><i className="ldr-pdot" />Evidence index<span className="ldr-chip sim">SIM</span></header>
      <div className="ldr-ev-body">
        <div className="ldr-folder" aria-hidden>
          <i className="back" /><i className="sheet s1" /><i className="sheet s2" /><i className="sheet s3" /><i className="front" />
        </div>
        <div className="ldr-ev-info">
          <p>INDEXED <b ref={count}>000</b><span> / 128</span></p>
          {FILES.map((f, i) => (
            <div key={f} className="ldr-file" style={{ '--k': i } as CSSProperties}><span>{f}</span><i /></div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SignalPanel({ reduce }: { reduce: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useFrame(({ t }) => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const w = c.width;
    const h = c.height;
    const tt = reduce ? 2200 : t;
    ctx.clearRect(0, 0, w, h);
    const waves: [string, number, number, number][] = [['rgba(139,110,255,.95)', 0.9, 2.2, 0.0016], ['rgba(79,140,255,.7)', 0.55, 3.7, -0.0011], ['rgba(185,167,255,.45)', 0.35, 6.1, 0.0022]];
    for (const [col, amp, freq, speed] of waves) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const u = x / w;
        const env = Math.sin(u * Math.PI);
        const y = h / 2 + Math.sin(u * freq * Math.PI * 2 + tt * speed * 6) * h * 0.36 * amp * env + Math.sin(u * 17 + tt * 0.004) * 2.2 * env;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  });
  return (
    <section className="ldr-panel ldr-sig" style={{ '--d': '1.05s' } as CSSProperties} aria-label="Signal preview">
      <header className="ldr-ph"><i className="ldr-pdot" />Data link<span className="ldr-bars" aria-hidden><i /><i /><i /><i /><i /></span><span className="ldr-chip sim">SIM</span></header>
      <canvas ref={canvas} width={480} height={56} aria-hidden />
    </section>
  );
}

export function Radar() {
  return (
    <div className="ldr-radar" aria-hidden>
      <i className="sweep" /><i className="r1" /><i className="r2" /><i className="r3" />
      <i className="blip b1" /><i className="blip b2" /><i className="blip b3" />
    </div>
  );
}

export const pendingLabels = (statuses: TaskStatus[]) => statuses.map((s, i) => (s === 'pending' ? TASK_LABELS[i] : '')).filter(Boolean);
