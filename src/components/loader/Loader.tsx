import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Boot } from '../../hooks/useBootstrap';
import { useReduceMotion } from '../../lib/motionPref';
import { Backdrop } from './Backdrop';
import { CctvPanel } from './CctvPanel';
import { ClockContext, FrameClock, useFrame } from './clock';
import { FingerprintPanel } from './FingerprintPanel';
import { LogoStage } from './LogoStage';
import { ChecklistPanel, EvidencePanel, Radar, SignalPanel, TerminalPanel, pendingLabels } from './panels';
import { DURATION, EXIT_MS, EXIT_MS_REDUCED, READY_HOLD, STAGES, clamp01, stageAt } from './timeline';
import './loader.css';

const SEEN_KEY = 'echoshift:loader-seen';

const readSeen = () => { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };

type Phase = 'run' | 'wait' | 'ready' | 'error' | 'exit';

interface Props { boot: Boot; onReveal: () => void; onDone: () => void }

function Inner({ boot, onReveal, onDone, clock }: Props & { clock: FrameClock }) {
  const reduce = useReduceMotion();
  const seen = useMemo(readSeen, []);
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const pctEl = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const lastPct = useRef(-1);
  const lastStage = useRef(0);
  const timeUp = useRef(false);
  const pointer = useRef({ x: 0, y: 0, cx: 0, cy: 0, at: -1e9 });
  const [stage, setStage] = useState(0);
  const [timeDone, setTimeDone] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [msg, setMsg] = useState({ cur: 's0', prev: '' });
  const [lite, setLite] = useState(false);
  const perf = useRef({ n: 0, t0: -1, n0: 0, checked: false });
  const reveal = useRef(onReveal);
  const finish = useRef(onDone);
  reveal.current = onReveal;
  finish.current = onDone;

  const phase: Phase = exiting ? 'exit' : !timeDone ? 'run' : boot.failed ? 'error' : boot.ready ? 'ready' : 'wait';
  const complete = phase === 'ready' || phase === 'exit';
  const msgId = phase === 'error' ? 'error' : complete ? 'ready' : phase === 'wait' ? 'wait' : `s${stage}`;

  useEffect(() => { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { } }, []);
  useEffect(() => { document.documentElement.style.overflow = exiting ? '' : 'hidden'; }, [exiting]);
  useEffect(() => () => { document.documentElement.style.overflow = ''; }, []);
  useEffect(() => { setMsg((m) => (m.cur === msgId ? m : { cur: msgId, prev: m.cur })); }, [msgId]);

  useEffect(() => {
    if (phase !== 'ready') return undefined;
    const id = window.setTimeout(() => { setExiting(true); reveal.current(); }, reduce ? 500 : READY_HOLD);
    return () => window.clearTimeout(id);
  }, [phase, reduce]);

  useEffect(() => {
    if (!exiting) return undefined;
    const id = window.setTimeout(() => finish.current(), reduce ? EXIT_MS_REDUCED : EXIT_MS);
    return () => window.clearTimeout(id);
  }, [exiting]);

  useFrame(({ t, dt }) => {
    const p = clamp01(t / DURATION);
    const pct = Math.floor(p * 100);
    if (fill.current) fill.current.style.transform = `scaleX(${p})`;
    if (head.current) head.current.style.left = `${p * 100}%`;
    if (pct !== lastPct.current) {
      lastPct.current = pct;
      if (pctEl.current) pctEl.current.textContent = `${pct}%`;
      track.current?.setAttribute('aria-valuenow', String(pct));
    }
    const pf = perf.current;
    pf.n++;
    if (!pf.checked) {
      if (pf.t0 < 0 && t >= 500) { pf.t0 = t; pf.n0 = pf.n; }
      else if (pf.t0 >= 0 && t - pf.t0 >= 1300) {
        pf.checked = true;
        if (((pf.n - pf.n0) / (t - pf.t0)) * 1000 < 24) setLite(true);
      }
    }
    const s = stageAt(t);
    if (s !== lastStage.current) { lastStage.current = s; setStage(s); }
    if (t >= DURATION && !timeUp.current) { timeUp.current = true; setTimeDone(true); }

    const el = root.current;
    if (!el || reduce) return;
    const m = pointer.current;
    const idle = t - m.at > 2500;
    const tx = idle ? Math.sin(t / 3600) * 0.45 : m.x;
    const ty = idle ? Math.cos(t / 4300) * 0.3 : m.y;
    const k = 1 - Math.exp(-dt / 220);
    m.cx += (tx - m.cx) * k;
    m.cy += (ty - m.cy) * k;
    el.style.setProperty('--mx', m.cx.toFixed(3));
    el.style.setProperty('--my', m.cy.toFixed(3));
  });

  const stageDef = STAGES[Math.min(stage, STAGES.length - 1)];
  const pending = pendingLabels(boot.statuses);
  const text = (id: string) => (id === 'ready' ? (boot.warnings.length ? 'ENVIRONMENT READY · LIMITED CHECKS' : 'ENVIRONMENT READY')
    : id === 'wait' ? 'Finalizing workspace'
    : id === 'error' ? 'Initialization failed'
    : STAGES[Number(id.slice(1))]?.label ?? '');
  const tag = (id: string) => (id === 'wait' ? 'live check' : id.startsWith('s') && STAGES[Number(id.slice(1))]?.kind === 'preview' ? 'visual preview' : '');
  const sub = phase === 'wait' ? `Waiting for: ${pending.join(', ') || 'startup tasks'}`
    : phase === 'error' ? boot.failure || 'A required module could not be loaded.'
    : complete ? (boot.warnings.length ? 'Some integrity checks are degraded. Details are in the console.' : 'All startup checks passed')
    : stageDef.kind === 'preview' ? 'Illustrative preview. No evidence is processed while loading.' : 'Running startup checks';

  const classes = ['ldr-root', reduce ? 'is-reduced' : '', lite ? 'is-lite' : '', complete ? 'is-complete' : '', exiting ? 'is-exit' : '', phase === 'error' ? 'is-error' : '', phase === 'wait' ? 'is-wait' : ''].filter(Boolean).join(' ');

  return (
    <div
      ref={root}
      className={classes}
      role="dialog"
      aria-modal="true"
      aria-label="Loading EchoShift"
      style={{ '--mx': 0, '--my': 0 } as CSSProperties}
      onPointerMove={(e: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
        const r = e.currentTarget.getBoundingClientRect();
        pointer.current.x = ((e.clientX - r.left) / r.width) * 2 - 1;
        pointer.current.y = ((e.clientY - r.top) / r.height) * 2 - 1;
        pointer.current.at = clock.t;
      }}
    >
      <Backdrop reduce={reduce} lite={lite} />
      <div className="ldr-vignette" aria-hidden />

      <div className="ldr-controls">
        {seen && !timeDone && <button type="button" onClick={() => clock.jump(DURATION)}>Skip</button>}
      </div>

      <div className="ldr-stage">
        <div className="ldr-col ldr-left">
          <ChecklistPanel boot={boot} />
          <CctvPanel complete={complete} reduce={reduce} />
          <TerminalPanel boot={boot} />
        </div>

        <div className="ldr-center">
          <LogoStage reduce={reduce} />
          <h1 className="ldr-word"><span className="e">Echo</span><span className="s">Shift</span></h1>
          <p className="ldr-tag">Investigate <i>•</i> Analyze <i>•</i> Uncover</p>

          <div className="ldr-progress">
            <div ref={track} className="ldr-track-bar" role="progressbar" aria-label="EchoShift loading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
              <div ref={fill} className="ldr-fill" />
              <i ref={head} className="ldr-head" />
            </div>
            <span ref={pctEl} className="ldr-pct">0%</span>
          </div>

          <div className="ldr-status" aria-hidden>
            {phase === 'error' ? <i className="ldr-x" /> : complete ? <i className="ldr-tick" /> : <i className="ldr-spin" />}
            <div className="ldr-msgs">
              {msg.prev && !reduce && <span key={`o-${msg.prev}`} className="ldr-msg out">{text(msg.prev)}</span>}
              <span key={`i-${msg.cur}`} className="ldr-msg in">{text(msg.cur)}{tag(msg.cur) && <em>{tag(msg.cur)}</em>}</span>
            </div>
          </div>
          <p className="ldr-sub" aria-hidden>{sub}</p>
          {phase === 'error' && <button type="button" className="ldr-retry" onClick={() => window.location.reload()}>Reload</button>}
        </div>

        <div className="ldr-col ldr-right">
          <p className="ldr-trace" aria-hidden>Trace the truth</p>
          <FingerprintPanel complete={complete} />
          <EvidencePanel />
          <SignalPanel reduce={reduce} />
        </div>
      </div>

      <div className="ldr-platform" aria-hidden><i className="p1" /><i className="p2" /><i className="p3" /><i className="wave" /><i className="column" /></div>
      <Radar />
      <p className="ldr-foot" aria-hidden>ECHOSHIFT<span>Digital Forensics Platform</span></p>
      <p className="ldr-note" aria-hidden>Surveillance footage is a real sample clip; fingerprint, evidence and signal panels are illustrative previews.</p>
      <p className="ldr-sr" role="status" aria-live="polite">{text(msgId)}</p>
    </div>
  );
}

export function Loader(props: Props) {
  const clock = useMemo(() => new FrameClock(), []);
  useEffect(() => { clock.start(); return () => clock.stop(); }, [clock]);
  return (
    <ClockContext.Provider value={clock}>
      <Inner {...props} clock={clock} />
    </ClockContext.Provider>
  );
}
