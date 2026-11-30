import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useFrame } from './clock';
import { stamp } from './timeline';

const SRC = `${import.meta.env.BASE_URL}cctv.mp4`;

// Real surveillance footage (OpenCV sample "vtest", pedestrians on a walkway), muted and looping.
export function CctvPanel({ complete }: { complete: boolean; reduce?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const timeEl = useRef<HTMLSpanElement>(null);
  const lastSec = useRef(-1);

  useEffect(() => {
    const v = video.current;
    if (!v) return undefined;
    v.muted = true;
    const play = () => { void v.play().catch(() => { }); };
    play();
    v.addEventListener('canplay', play);
    return () => v.removeEventListener('canplay', play);
  }, []);

  useFrame(() => {
    const sec = Math.floor(Date.now() / 1000);
    if (timeEl.current && lastSec.current !== sec) { lastSec.current = sec; timeEl.current.textContent = stamp(new Date()); }
  });

  return (
    <section className="ldr-panel ldr-cctv" style={{ '--d': '0.55s' } as CSSProperties} aria-label="Surveillance feed">
      <header className="ldr-ph"><i className="ldr-pdot" />Surveillance feed<span className="ldr-chip">CAM-04</span></header>
      <div className="ldr-cctv-frame">
        <video ref={video} src={SRC} autoPlay muted loop playsInline preload="auto" aria-hidden />
        <div className="ldr-cctv-hud" aria-hidden>
          <span className="ldr-rec"><i />REC</span>
          <span ref={timeEl} className="ldr-cctv-time">0000-00-00 00:00:00</span>
          <span className="ldr-cctv-cam">CAM-04 · LOT B NORTH</span>
          <span className="ldr-cctv-stat" data-state={complete ? 'done' : 'idle'}>{complete ? 'FEED LIVE' : 'MONITORING'}</span>
        </div>
      </div>
    </section>
  );
}
