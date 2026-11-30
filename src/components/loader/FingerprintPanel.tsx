import { useEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useFrame } from './clock';
import { FP_H, FP_SCAN_END, FP_SCAN_START, FP_W, buildRidgeData, paintRidges } from './fingerprint';
import { clamp01 } from './timeline';

export function FingerprintPanel({ complete }: { complete: boolean }) {
  const data = useMemo(() => buildRidgeData(), []);
  const dim = useRef<HTMLCanvasElement>(null);
  const lit = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const ridges = useRef<HTMLSpanElement>(null);
  const points = useRef<HTMLSpanElement>(null);
  const shown = useRef({ chip: '', ridges: -1, points: -1 });

  useEffect(() => {
    if (dim.current) paintRidges(dim.current, data, 'rgba(139,120,255,.30)', 1.1, null);
    if (lit.current) paintRidges(lit.current, data, 'rgba(214,204,255,.98)', 1.3, 'rgba(139,110,255,1)');
  }, [data]);

  useFrame(({ t }) => {
    const p = clamp01((t - FP_SCAN_START) / (FP_SCAN_END - FP_SCAN_START));
    frame.current?.style.setProperty('--scan', p.toFixed(4));
    const r = Math.round(p * 100);
    if (ridges.current && shown.current.ridges !== r) { shown.current.ridges = r; ridges.current.textContent = `${r}%`; }
    const n = data.minutiae.filter((m) => m.y / FP_H < p).length;
    if (points.current && shown.current.points !== n) { shown.current.points = n; points.current.textContent = `${String(n).padStart(2, '0')}/${data.minutiae.length}`; }
    const label = p >= 1 ? 'ANALYZED' : 'SCANNING';
    if (chip.current && shown.current.chip !== label) { shown.current.chip = label; chip.current.textContent = label; chip.current.dataset.state = p >= 1 ? 'done' : 'scan'; }
  });

  return (
    <section className="ldr-panel ldr-fp" data-complete={complete ? '1' : '0'} style={{ '--d': '0.7s' } as CSSProperties} aria-label="Fingerprint scan preview">
      <header className="ldr-ph"><i className="ldr-pdot" />Biometric trace<span ref={chip} className="ldr-chip" data-state="scan">SCANNING</span></header>
      <div ref={frame} className="ldr-fp-frame" style={{ '--scan': 0 } as CSSProperties}>
        <canvas ref={dim} className="ldr-fp-dim" aria-hidden />
        <canvas ref={lit} className="ldr-fp-lit" aria-hidden />
        {data.minutiae.map((m, i) => (
          <i key={i} className="ldr-min" aria-hidden style={{ left: `${(m.x / FP_W) * 100}%`, top: `${(m.y / FP_H) * 100}%`, '--y': (m.y / FP_H).toFixed(3) } as CSSProperties} />
        ))}
        <div className="ldr-fp-laser" aria-hidden />
        <span className="ldr-fp-c tl" /><span className="ldr-fp-c tr" /><span className="ldr-fp-c bl" /><span className="ldr-fp-c br" />
      </div>
      <footer className="ldr-pf">
        <span>RIDGE MAP <b ref={ridges}>0%</b></span>
        <span>MINUTIAE <b ref={points}>00/{String(data.minutiae.length).padStart(2, '0')}</b></span>
      </footer>
    </section>
  );
}
