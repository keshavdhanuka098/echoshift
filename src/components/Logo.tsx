import { motion, useTransform, type MotionValue } from 'framer-motion';
import { useId } from 'react';

const RINGS = [8, 15, 22];
const CY = 42;
const SHIFT = { x: 3, y: -3 }; // the "shift": right half of the fingerprint is displaced, breaking the signal

/** Fingerprint ridges + network nodes + a broken (shifted, dashed) signal path. */
export function LogoMark({ size = 40, draw = false, className = '' }: { size?: number; draw?: boolean; className?: string }) {
  const id = useId();
  const stroke = (delay: number): Record<string, unknown> =>
    draw
      ? { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { duration: 0.9, delay, ease: 'easeOut' as const } }
      : {};
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} fill="none" role="img" aria-label="ECHOSHIFT">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E6A23C" /><stop offset="1" stopColor="#7C94AF" />
        </linearGradient>
      </defs>
      <g strokeWidth="3.2" strokeLinecap="round">
        {RINGS.map((r, i) => (
          <g key={r}>
            <motion.path d={`M${32 - r} ${CY}A${r} ${r} 0 0 1 32 ${CY - r}`} stroke="#E6A23C" {...stroke(i * 0.15)} />
            <motion.path d={`M32 ${CY - r}A${r} ${r} 0 0 1 ${32 + r} ${CY}`} stroke="#7C94AF"
              transform={`translate(${SHIFT.x} ${SHIFT.y})`} {...stroke(0.3 + i * 0.15)} />
          </g>
        ))}
        <motion.path d="M32 44V53" stroke="#E6A23C" strokeDasharray="2.5 3.5" {...stroke(0.8)} />
      </g>
      {/* broken signal between the two halves at each ring apex */}
      <g stroke={`url(#${id}-g)`} strokeWidth="1" strokeDasharray="1.5 2">
        {RINGS.map((r) => <line key={r} x1="32" y1={CY - r} x2={32 + SHIFT.x} y2={CY - r + SHIFT.y} />)}
      </g>
      {/* network nodes */}
      <g>
        {RINGS.map((r) => (
          <g key={r}>
            <circle cx={32 - r} cy={CY} r="1.9" fill="#E6A23C" />
            <circle cx={32 + r + SHIFT.x} cy={CY + SHIFT.y} r="1.9" fill="#7C94AF" />
          </g>
        ))}
        <circle cx="32" cy="56" r="2.4" fill="#E6A23C" />
      </g>
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-semibold tracking-[0.22em] text-white ${className}`}>
      ECHO<span className="text-gradient">SHIFT</span>
    </span>
  );
}

type Variant = 'full' | 'compact' | 'loader';
export function Logo({ variant = 'full', className = '' }: { variant?: Variant; className?: string }) {
  if (variant === 'compact') return <LogoMark size={32} className={className} />;
  if (variant === 'loader')
    return (
      <div className={`flex flex-col items-center gap-5 ${className}`}>
        <div className="relative">
          
          <LogoMark size={112} draw />
        </div>
        <Wordmark className="text-2xl" />
      </div>
    );
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <LogoMark size={34} />
      <Wordmark className="text-[15px]" />
    </span>
  );
}

const clampR = { clamp: true } as const;
/** The logo drawn stroke by stroke, driven by a 0..1 progress value (used by the loader). */
export function LogoAssembly({ progress, size = 140 }: { progress: MotionValue<number>; size?: number }) {
  const id = useId();
  const arcL = RINGS.map((_, i) => useTransform(progress, [0.04 + i * 0.09, 0.2 + i * 0.09], [0, 1], clampR)); // eslint-disable-line react-hooks/rules-of-hooks
  const arcR = RINGS.map((_, i) => useTransform(progress, [0.3 + i * 0.09, 0.46 + i * 0.09], [0, 1], clampR)); // eslint-disable-line react-hooks/rules-of-hooks
  const stem = useTransform(progress, [0.58, 0.66], [0, 1], clampR);
  const links = useTransform(progress, [0.68, 0.76], [0, 1], clampR);
  const nodes = useTransform(progress, [0.74, 0.84], [0, 1], clampR);
  const nodeScale = useTransform(progress, [0.74, 0.84], [0.2, 1], clampR);
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" role="img" aria-label="ECHOSHIFT logo assembling" overflow="visible">
      <defs><linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#E6A23C" /><stop offset="1" stopColor="#7C94AF" /></linearGradient></defs>
      <g strokeWidth="2.6" strokeLinecap="round">
        {RINGS.map((r, i) => (
          <g key={r}>
            <motion.path d={`M${32 - r} ${CY}A${r} ${r} 0 0 1 32 ${CY - r}`} stroke="#E6A23C" style={{ pathLength: arcL[i] }} />
            <motion.path d={`M32 ${CY - r}A${r} ${r} 0 0 1 ${32 + r} ${CY}`} stroke="#7C94AF" transform={`translate(${SHIFT.x} ${SHIFT.y})`} style={{ pathLength: arcR[i] }} />
          </g>
        ))}
        <motion.path d="M32 44V53" stroke="#E6A23C" strokeDasharray="2.5 3.5" style={{ opacity: stem }} />
      </g>
      <motion.g stroke={`url(#${id}-g)`} strokeWidth="1" strokeDasharray="1.5 2" style={{ opacity: links }}>
        {RINGS.map((r) => <line key={r} x1="32" y1={CY - r} x2={32 + SHIFT.x} y2={CY - r + SHIFT.y} />)}
      </motion.g>
      <motion.g style={{ opacity: nodes, scale: nodeScale, transformOrigin: '32px 42px', transformBox: 'view-box' }}>
        {RINGS.map((r) => (<g key={r}><circle cx={32 - r} cy={CY} r="1.9" fill="#E6A23C" /><circle cx={32 + r + SHIFT.x} cy={CY + SHIFT.y} r="1.9" fill="#7C94AF" /></g>))}
        <circle cx="32" cy="56" r="2.4" fill="#E6A23C" />
      </motion.g>
    </svg>
  );
}
