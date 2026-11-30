export const FP_W = 200;
export const FP_H = 260;
export const FP_SCAN_START = 1500;
export const FP_SCAN_END = 6200;
export interface Minutia { x: number; y: number }
export interface RidgeData { segs: number[]; minutiae: Minutia[] }

const CELL = 2;
const COLS = FP_W / CELL + 1;
const ROWS = FP_H / CELL + 1;
const PERIOD = 4.4;

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function field(x: number, y: number) {
  const dx = x - 100;
  const dy = y - 120;
  const wx = dx + 7 * Math.sin(dy / 17) + 3 * Math.sin(dy / 6.5 + 1);
  const wy = dy + 4 * Math.sin(dx / 21);
  const s = 1 / (1 + Math.exp(-wy / 6));
  const ay = 1.15 * (1 - s) + 0.78 * s;
  const r = Math.sqrt((wx / 0.9) ** 2 + (wy / ay) ** 2);
  return r + 1.4 * Math.sin(x * 0.11 + y * 0.07) * Math.min(1, r / 30);
}

const EDGES: number[][] = [[], [3, 2], [2, 1], [3, 1], [0, 1], [3, 0, 2, 1], [0, 2], [3, 0], [0, 3], [0, 2], [0, 1, 3, 2], [0, 1], [3, 1], [2, 1], [3, 2], []];

let cache: RidgeData | null = null;

export function buildRidgeData(): RidgeData {
  if (cache) return cache;
  const vals = new Float32Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) vals[j * COLS + i] = field(i * CELL, j * CELL);
  const segs: number[] = [];
  for (let level = PERIOD; level < 150; level += PERIOD) {
    for (let j = 0; j < ROWS - 1; j++) {
      for (let i = 0; i < COLS - 1; i++) {
        const a = vals[j * COLS + i];
        const b = vals[j * COLS + i + 1];
        const c = vals[(j + 1) * COLS + i + 1];
        const d = vals[(j + 1) * COLS + i];
        const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
        const list = EDGES[idx];
        if (!list.length) continue;
        const x0 = i * CELL;
        const y0 = j * CELL;
        const pt = (e: number): [number, number] => {
          if (e === 0) return [x0 + CELL * ((level - a) / (b - a)), y0];
          if (e === 1) return [x0 + CELL, y0 + CELL * ((level - b) / (c - b))];
          if (e === 2) return [x0 + CELL * ((level - d) / (c - d)), y0 + CELL];
          return [x0, y0 + CELL * ((level - a) / (d - a))];
        };
        for (let k = 0; k < list.length; k += 2) {
          const p = pt(list[k]);
          const q = pt(list[k + 1]);
          segs.push(p[0], p[1], q[0], q[1]);
        }
      }
    }
  }
  const rand = rng(20261129);
  const inside: Minutia[] = [];
  for (let k = 0; k < segs.length; k += 4) {
    const mx = (segs[k] + segs[k + 2]) / 2;
    const my = (segs[k + 1] + segs[k + 3]) / 2;
    if (((mx - 100) / 68) ** 2 + ((my - 125) / 92) ** 2 < 1) inside.push({ x: mx, y: my });
  }
  const minutiae: Minutia[] = [];
  let guard = 0;
  while (minutiae.length < 14 && guard++ < 4000 && inside.length) {
    const c = inside[Math.floor(rand() * inside.length)];
    if (minutiae.every((m) => Math.hypot(m.x - c.x, m.y - c.y) > 30)) minutiae.push(c);
  }
  minutiae.sort((a, b) => a.y - b.y);
  cache = { segs, minutiae };
  return cache;
}

export function paintRidges(canvas: HTMLCanvasElement, data: RidgeData, stroke: string, width: number, glow: string | null) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = FP_W * 2;
  canvas.height = FP_H * 2;
  ctx.scale(2, 2);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(100, 125, 84, 114, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = stroke;
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 5; }
  ctx.beginPath();
  for (let k = 0; k < data.segs.length; k += 4) {
    ctx.moveTo(data.segs[k], data.segs[k + 1]);
    ctx.lineTo(data.segs[k + 2], data.segs[k + 3]);
  }
  ctx.stroke();
  ctx.restore();
}
