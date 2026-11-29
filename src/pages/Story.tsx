import { motion, motionValue, useScroll, useTransform, type MotionValue } from 'framer-motion';
import { ArrowRight, ChevronsDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { LogoMark } from '../components/Logo';
import { CREATORS } from '../lib/creators';
import { setReducedMotion, useReduceMotion } from '../lib/motionPref';
import { smoothScrollTo, startSmoothScroll } from '../lib/smoothScroll';
import { Frame, SceneBlind, SceneContamination, SceneDisagree, SceneMatrix, SceneTimeline } from '../components/story/Scenes';

const SEEN = 'echoshift.story.seen';
export const storySeen = () => { try { return sessionStorage.getItem(SEEN) === '1'; } catch { return false; } };
export const markStorySeen = () => { try { sessionStorage.setItem(SEEN, '1'); } catch { } };

type T = MotionValue<number>;
const CHAPTERS: { id: string; label: string; render: (t: T, done: { start: () => void; overview: () => void }) => ReactNode }[] = [
  { id: 'intro', label: 'Introduction', render: (t) => <Hero t={t} /> },
  { id: 'problem', label: 'The problem', render: (t) => <Frame t={t} kicker="01 · The problem" title={<>Four systems.<br />Four versions of the truth.</>} body="Logs from authentication, applications, networks and databases rarely agree. When they conflict, most tools raise an alert and leave you to guess which record to believe."><SceneDisagree t={t} /></Frame> },
  { id: 'time', label: 'Temporal truth', render: (t) => <Frame reverse t={t} kicker="02 · Temporal truth" title={<>One timeline,<br />honest about uncertainty.</>} body="Every event from every file is placed on a single UTC axis. The original timestamp stays beside the normalised one, each with an uncertainty interval, and clock drift, timezone slips, gaps and duplicates are flagged."><SceneTimeline t={t} /></Frame> },
  { id: 'contam', label: 'Contamination', render: (t) => <Frame t={t} kicker="03 · Evidence contamination" title={<>Doubt a file.<br />Watch the case change.</>} body="Mark any evidence as unverified, modified or compromised. ECHOSHIFT finds every conclusion that depended on it, shows which lose support, and keeps what independent evidence still holds up."><SceneContamination t={t} /></Frame> },
  { id: 'blind', label: 'Blind spots', render: (t) => <Frame reverse t={t} kicker="04 · Blind spots" title={<>Know what<br />you are missing.</>} body="Completeness is a plain count of investigative questions your evidence can actually answer, with an explanation of what each missing source would have settled."><SceneBlind t={t} /></Frame> },
  { id: 'matrix', label: 'Truth Matrix', render: (t) => <Frame t={t} kicker="05 · The Truth Matrix" title={<>Observed. Corroborated.<br />Contradicted. Unknown.</>} body="Everything lands in one place. Click any conclusion to see its supporting evidence, what contradicts it, what it depends on and where it is limited. Nothing is claimed without a citation."><SceneMatrix t={t} /></Frame> },
  { id: 'team', label: 'The team', render: (t) => <Team t={t} /> },
  { id: 'start', label: 'Start', render: (t, d) => <Finale t={t} done={d} /> },
];
const N = CHAPTERS.length;

function Hero({ t }: { t: T }) {
  const o = useTransform(t, [0, 0.75, 1], [1, 1, 0]), s = useTransform(t, [0, 1], [1, 1.12]);
  return (
    <motion.div style={{ opacity: o }} className="flex h-full flex-col items-center justify-center px-6 text-center">
      <motion.div style={{ scale: s }}><LogoMark size={96} draw /></motion.div>
      <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.32em] text-slate-500">Forensic evidence platform</p>
      <h1 className="mt-3 text-5xl font-semibold tracking-tight text-white md:text-7xl">ECHO<span className="text-cyan-echo">SHIFT</span></h1>
      <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400 md:text-lg">Logs never agree. ECHOSHIFT shows what the evidence proves, what contradicts it, what rests on unreliable records, and what remains unknown.</p>
      <p className="mt-12 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-slate-500">Scroll to begin <ChevronsDown size={14} className="animate-bounce" aria-hidden /></p>
    </motion.div>
  );
}
function Team({ t }: { t: T }) {
  const head = useTransform(t, [0, 0.25], [0, 1], { clamp: true }), headY = useTransform(t, [0, 0.25], [24, 0], { clamp: true });
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-4xl flex-col items-center justify-center px-6 pb-6 pt-16 text-center">
      <motion.div style={{ opacity: head, y: headY }}>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-echo">06 · The team</p>
        <h2 className="mt-3 text-3xl font-semibold leading-[1.1] tracking-tight text-white md:text-5xl">Built by two people<br />who distrust logs.</h2>
      </motion.div>
      <div className="mt-5 grid w-full gap-3 sm:mt-8 sm:grid-cols-2 md:gap-6">
        {CREATORS.map((c, i) => <Person key={c.name} t={t} i={i} c={c} />)}
      </div>
    </div>
  );
}
function Person({ t, i, c }: { t: T; i: number; c: (typeof CREATORS)[number] }) {
  const a = 0.12 + i * 0.12;
  const o = useTransform(t, [a, a + 0.28], [0, 1], { clamp: true }), y = useTransform(t, [a, a + 0.28], [48, 0], { clamp: true }), sc = useTransform(t, [a, a + 0.28], [0.94, 1], { clamp: true });
  return (
    <motion.div style={{ opacity: o, y, scale: sc }} className="rounded border border-white/[0.09] bg-[#0B1118]/90 p-5 md:p-6">
      <img src={`${import.meta.env.BASE_URL}${c.photo}`} alt={`Portrait of ${c.name}`} width={96} height={96} className="mx-auto h-16 w-16 rounded border border-white/15 object-cover sm:h-20 sm:w-20 md:h-24 md:w-24" />
      <p className="mt-3 text-lg font-semibold text-white">{c.name}</p>
      <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-amber-300">{c.role}</p>
      <p className="mx-auto mt-2 hidden max-w-[18rem] text-xs leading-relaxed text-slate-400 sm:block md:text-sm">{c.focus}</p>
      <a href={`mailto:${c.email}`} className="mt-3 block break-all text-xs text-slate-300 hover:text-cyan-echo">{c.email}</a>
      <a href={`tel:${c.tel}`} className="mt-1 hidden text-xs text-slate-400 hover:text-cyan-echo sm:block">{c.phone}</a>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <a href={c.linkedin} target="_blank" rel="noopener noreferrer" className="rounded border border-cyan-echo/30 px-3 py-1.5 text-xs text-cyan-echo hover:bg-cyan-echo/10">LinkedIn <span aria-hidden>↗</span><span className="sr-only"> profile of {c.name}, opens in a new tab</span></a>
        <a href={c.instagram} target="_blank" rel="noopener noreferrer" className="rounded border border-cyan-echo/30 px-3 py-1.5 text-xs text-cyan-echo hover:bg-cyan-echo/10">Instagram <span aria-hidden>↗</span><span className="sr-only"> profile of {c.name}, opens in a new tab</span></a>
      </div>
    </motion.div>
  );
}
function Finale({ t, done }: { t: T; done: { start: () => void; overview: () => void } }) {
  const o = useTransform(t, [0, 0.3], [0, 1], { clamp: true }), y = useTransform(t, [0, 0.3], [30, 0], { clamp: true });
  return (
    <motion.div style={{ opacity: o, y }} className="flex h-full flex-col items-center justify-center px-6 text-center">
      <LogoMark size={64} />
      <h2 className="mt-6 max-w-3xl text-3xl font-semibold leading-tight tracking-tight text-white md:text-5xl">Reconstruct the truth.<br />Expose uncertainty.<br /><span className="text-cyan-echo">Trace every conclusion.</span></h2>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={done.start} autoFocus className="inline-flex items-center gap-2 rounded bg-cyan-echo px-7 py-3.5 text-sm font-semibold text-ink transition-transform hover:-translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-white">Start investigation <ArrowRight size={16} aria-hidden /></button>
        <button type="button" onClick={done.overview} className="rounded border border-white/20 px-5 py-3.5 text-sm text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70">Read the overview</button>
      </div>
      <p className="mt-6 text-xs text-slate-500">Opens the workspace with a demo case you can explore straight away.</p>
    </motion.div>
  );
}

function Chapter({ i, p, reduce, done }: { i: number; p: T; reduce: boolean; done: { start: () => void; overview: () => void } }) {
  const a = i / N, b = (i + 1) / N;
  const local = useTransform(p, [a, b], [0, 1], { clamp: true });
  const opacity = useTransform(p, [a - 0.025, a + 0.025, b - 0.025, b + 0.025], [i === 0 ? 1 : 0, 1, 1, i === N - 1 ? 1 : 0], { clamp: true });
  const y = useTransform(p, [a - 0.025, a + 0.025, b - 0.025, b + 0.025], [i === 0 ? 0 : 40, 0, 0, i === N - 1 ? 0 : -40], { clamp: true });
  const visibility = useTransform(opacity, (v) => (v > 0.02 ? 'visible' : 'hidden'));
  const body = CHAPTERS[i].render(reduce ? motionValue(i === 0 ? 0 : 1) : local, done);
  if (reduce) return <section aria-label={CHAPTERS[i].label} className="min-h-screen">{body}</section>;
  return <motion.section aria-label={CHAPTERS[i].label} style={{ opacity, y, visibility }} className="absolute inset-0">{body}</motion.section>;
}

export default function Story({ onDone }: { onDone: (to: 'investigate' | 'home') => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReduceMotion();

  useEffect(() => (reduce ? undefined : startSmoothScroll()), [reduce]);

  useLayoutEffect(() => {
    const prev = history.scrollRestoration;
    try { history.scrollRestoration = 'manual'; } catch { }
    const top = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    top();
    const raf = requestAnimationFrame(top), t = window.setTimeout(top, 120);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); try { history.scrollRestoration = prev; } catch { } };
  }, []);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const bar = useTransform(scrollYProgress, (v) => `${v * 100}%`);
  const done = { start: () => { markStorySeen(); onDone('investigate'); }, overview: () => { markStorySeen(); onDone('home'); } };
  const goto = (i: number) => { const el = ref.current; if (!el) return; const span = el.offsetHeight - window.innerHeight; const top = el.offsetTop + (i / N) * span + (i === N - 1 ? span / N * 0.6 : span / N * 0.25); if (reduce) window.scrollTo({ top, behavior: 'auto' }); else smoothScrollTo(top); };

  return (
    <div className="bg-[#06090E] text-slate-100">
      <div aria-hidden className="grid-bg pointer-events-none fixed inset-0 opacity-50" />
      <header className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-4">
        <span className="flex items-center gap-2"><LogoMark size={22} /><span className="font-mono text-[11px] font-semibold tracking-[0.25em] text-slate-300">ECHO<span className="text-cyan-echo">SHIFT</span></span></span>
        <span className="flex items-center gap-2">
          <button type="button" aria-pressed={reduce} onClick={() => setReducedMotion(!reduce)} className="rounded border border-white/15 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-slate-400 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70">Motion: {reduce ? 'off' : 'on'}</button>
          <button type="button" onClick={() => goto(N - 1)} className="rounded border border-white/15 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-slate-300 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-echo/70">Skip to end</button>
        </span>
      </header>
      {!reduce && <motion.div aria-hidden style={{ width: bar }} className="fixed left-0 top-0 z-30 h-[2px] bg-cyan-echo" />}
      {!reduce && (
        <nav aria-label="Story chapters" className="fixed right-4 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-3 md:flex">
          {CHAPTERS.map((c, i) => <Dot key={c.id} i={i} p={scrollYProgress} label={c.label} onClick={() => goto(i)} />)}
        </nav>)}
      <div ref={ref} style={reduce ? undefined : { height: `${N * 110}vh` }} className="relative">
        <div className={reduce ? '' : 'sticky top-0 h-screen overflow-hidden'}>
          <div className={reduce ? '' : 'relative h-full'}>{CHAPTERS.map((_, i) => <Chapter key={i} i={i} p={scrollYProgress} reduce={reduce} done={done} />)}</div>
        </div>
      </div>
    </div>
  );
}

function Dot({ i, p, label, onClick }: { i: number; p: T; label: string; onClick: () => void }) {
  const a = i / N, b = (i + 1) / N;
  const s = useTransform(p, [a - 0.001, a, b - 0.001, b], [0.6, 1.5, 1.5, 0.6], { clamp: true });
  const bg = useTransform(p, (v) => (v >= a - 0.001 && (v < b || i === N - 1) ? '#E6A23C' : 'rgba(255,255,255,0.25)'));
  return <button type="button" onClick={onClick} aria-label={`Go to ${label}`} title={label} className="group flex h-4 w-4 items-center justify-center focus:outline-none"><motion.span style={{ scale: s, background: bg }} className="block h-2 w-2 rounded-full group-focus-visible:ring-2 group-focus-visible:ring-white" /></button>;
}
