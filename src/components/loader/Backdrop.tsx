import { useEffect, useRef } from 'react';
import { useFrame } from './clock';

interface Particle { x: number; y: number; z: number; v: number; r: number; ph: number; hue: number }

export function Backdrop({ reduce, lite }: { reduce: boolean; lite: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dims = useRef({ w: 0, h: 0 });
  const parts = useRef<Particle[]>([]);
  const dirty = useRef(true);
  const still = useRef(reduce);
  still.current = reduce;
  const off = useRef(lite);
  off.current = lite;

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    const parent = c?.parentElement;
    if (!c || !ctx || !parent) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const size = () => {
      dims.current = { w: parent.clientWidth, h: parent.clientHeight };
      c.width = Math.round(dims.current.w * dpr);
      c.height = Math.round(dims.current.h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirty.current = true;
    };
    size();
    const count = window.innerWidth < 700 ? 38 : 84;
    parts.current = Array.from({ length: count }, (_, i) => {
      const a = (i * 9301 + 49297) % 233280 / 233280;
      const b = (i * 7919 + 12345) % 233280 / 233280;
      const z = 0.25 + ((i * 31) % 100) / 133;
      return { x: a, y: b, z, v: 0.012 + z * 0.03, r: 0.6 + z * 1.5, ph: i * 1.7, hue: 238 + ((i * 13) % 50) };
    });
    window.addEventListener('resize', size);
    return () => window.removeEventListener('resize', size);
  }, []);

  useEffect(() => { dirty.current = true; }, [reduce]);

  useFrame(({ t, dt }) => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || off.current) return;
    if (still.current && !dirty.current) return;
    dirty.current = false;
    const { w, h } = dims.current;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of parts.current) {
      if (!still.current) {
        p.y -= (p.v * dt) / 1000;
        p.x += Math.sin(t / 1800 + p.ph) * 0.00005 * dt;
        if (p.y < -0.02) { p.y = 1.02; p.x = (p.x + 0.37) % 1; }
        if (p.x < 0) p.x += 1;
        if (p.x > 1) p.x -= 1;
      }
      const tw = still.current ? 0.8 : 0.6 + 0.4 * Math.sin(t / 700 + p.ph);
      const a = (0.22 + 0.55 * p.z) * tw;
      const x = p.x * w;
      const y = p.y * h;
      ctx.fillStyle = `hsla(${p.hue},95%,${68 + 22 * p.z}%,${a * 0.16})`;
      ctx.beginPath(); ctx.arc(x, y, p.r * 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `hsla(${p.hue},95%,${72 + 20 * p.z}%,${a})`;
      ctx.beginPath(); ctx.arc(x, y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  });

  return (
    <div className="ldr-bg" aria-hidden>
      <i className="ldr-light a" />
      <i className="ldr-light b" />
      <i className="ldr-beam" />
      <svg className="ldr-arcs" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="ldr-arc-g" x1="0" x2="1"><stop offset="0" stopColor="#7C5CFF" stopOpacity="0" /><stop offset=".5" stopColor="#8F7BFF" stopOpacity=".55" /><stop offset="1" stopColor="#4F7BFF" stopOpacity="0" /></linearGradient>
        </defs>
        <ellipse cx="800" cy="440" rx="760" ry="250" fill="none" stroke="url(#ldr-arc-g)" strokeWidth="1" transform="rotate(-8 800 440)" />
        <ellipse cx="800" cy="460" rx="620" ry="190" fill="none" stroke="url(#ldr-arc-g)" strokeWidth="1" strokeDasharray="2 9" transform="rotate(6 800 460)" className="dash" />
        <path d="M-40 160 C 260 40, 520 20, 760 70" fill="none" stroke="url(#ldr-arc-g)" strokeWidth="1.2" />
        <path d="M1640 760 C 1380 880, 1120 880, 900 820" fill="none" stroke="url(#ldr-arc-g)" strokeWidth="1.2" />
      </svg>
      <div className="ldr-floor"><div className="ldr-floor-grid" /></div>
      <canvas ref={canvas} className="ldr-particles" />
    </div>
  );
}
