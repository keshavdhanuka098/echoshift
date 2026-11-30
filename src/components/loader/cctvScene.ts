import { DURATION, clamp01 } from './timeline';

export const W = 384;
export const H = 240;
export const WALK_IN = 400;
export const WALK_OUT = 6700;

const HORIZON = H * 0.4;
const GROUND = H * 0.9;
const BODY = H * 0.56;
const CYCLE = WALK_OUT - WALK_IN + 400;
const LAMPS = [W * 0.27, W * 0.73];
const CADENCE = 0.8;

type Pt = [number, number];
export interface Box { x: number; y: number; w: number; h: number }

export const sceneTime = (t: number) => (t < DURATION ? t : WALK_IN + ((t - WALK_IN) % CYCLE));
export const walkerX = (tm: number) => (-0.13 + ((tm - WALK_IN) / (WALK_OUT - WALK_IN)) * 1.26) * W;

export interface Pose {
  hip: Pt; shoulder: Pt; head: Pt; headR: number;
  knee: [Pt, Pt]; ankle: [Pt, Pt]; toe: [Pt, Pt];
  elbow: [Pt, Pt]; wrist: [Pt, Pt];
  lum: number; x: number;
}

const at = (p: Pt, len: number, ang: number): Pt => [p[0] + len * Math.sin(ang), p[1] + len * Math.cos(ang)];

function leg(psi: number) {
  const th = 0.42 * Math.sin(psi);
  const n = ((((psi + Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI / 2;
  let kn = 0.06;
  if (n < Math.PI / 2) kn += 0.95 * Math.sin(Math.PI * Math.pow((n + Math.PI / 2) / Math.PI, 0.8));
  return { th, kn };
}

export function computePose(tm: number): Pose {
  const x = walkerX(tm);
  const phi = (tm / 1000) * Math.PI * 2 * CADENCE;
  const L1 = BODY * 0.245;
  const L2 = BODY * 0.245;
  const T = BODY * 0.3;
  const headR = BODY * 0.062;
  const UA = BODY * 0.165;
  const FA = BODY * 0.15;
  const foot = BODY * 0.13;
  const legs = [leg(phi), leg(phi + Math.PI)];
  const drops = legs.map((l) => L1 * Math.cos(l.th) + L2 * Math.cos(l.th - l.kn));
  const hip: Pt = [x, GROUND - 4 - Math.max(drops[0], drops[1])];
  const knee = legs.map((l) => at(hip, L1, l.th)) as [Pt, Pt];
  const ankle = legs.map((l, i) => at(knee[i], L2, l.th - l.kn)) as [Pt, Pt];
  const toe = legs.map((l, i) => {
    const a = -(l.th - l.kn) * 0.45;
    return [ankle[i][0] + foot * Math.cos(a), ankle[i][1] + foot * Math.sin(a)] as Pt;
  }) as [Pt, Pt];
  const lean = 0.07 + 0.015 * Math.sin(2 * phi);
  const shoulder: Pt = [hip[0] + T * Math.sin(lean), hip[1] - T * Math.cos(lean)];
  const head: Pt = [shoulder[0] + BODY * 0.025, shoulder[1] - BODY * 0.035 - headR];
  const armPsi = [phi + Math.PI, phi];
  const swing = armPsi.map((p) => 0.38 * Math.sin(p));
  const bend = armPsi.map((p) => 0.28 + 0.34 * Math.max(0, Math.sin(p)));
  const elbow = swing.map((a) => at(shoulder, UA, a)) as [Pt, Pt];
  const wrist = swing.map((a, i) => at(elbow[i], FA, a + bend[i])) as [Pt, Pt];
  const lum = Math.max(...LAMPS.map((l) => Math.exp(-(((x - l) / 70) ** 2))));
  return { hip, shoulder, head, headR, knee, ankle, toe, elbow, wrist, lum, x };
}

export function poseBounds(p: Pose): Box {
  const pts: Pt[] = [p.hip, p.shoulder, ...p.knee, ...p.ankle, ...p.toe, ...p.elbow, ...p.wrist, [p.head[0] - p.headR, p.head[1] - p.headR * 1.1], [p.head[0] + p.headR, p.head[1]]];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  const padX = 9;
  const padY = 6;
  return { x: x0 - padX, y: y0 - padY, w: x1 - x0 + padX * 2, h: y1 - y0 + padY * 2 };
}

const tone = (v: number, lum: number, a = 1) => {
  const k = (0.72 + 0.7 * lum) * v;
  return `rgba(${Math.round(k * 0.84)},${Math.round(k * 0.93)},${Math.round(Math.min(255, k))},${a})`;
};
const grey = (v: number, a = 1) => `rgba(${Math.round(v * 0.84)},${Math.round(v * 0.93)},${Math.round(v)},${a})`;

function limb(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, w: number, col: string, hi: string) {
  ctx.lineCap = 'round';
  ctx.lineWidth = w;
  ctx.strokeStyle = col;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.lineWidth = Math.max(1, w * 0.26);
  ctx.strokeStyle = hi;
  ctx.beginPath(); ctx.moveTo(a[0] - w * 0.2, a[1] - w * 0.22); ctx.lineTo(b[0] - w * 0.2, b[1] - w * 0.22); ctx.stroke();
}

function softEllipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, inner: string, outer: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCar(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const w = W * 0.3;
  const h = H * 0.17;
  ctx.fillStyle = grey(30);
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + w * 0.06, y - h * 0.45); ctx.lineTo(x + w * 0.26, y - h * 0.62); ctx.lineTo(x + w * 0.46, y - h);
  ctx.lineTo(x + w * 0.76, y - h); ctx.lineTo(x + w * 0.9, y - h * 0.55); ctx.lineTo(x + w, y - h * 0.42); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = grey(58, 0.7);
  ctx.beginPath(); ctx.moveTo(x + w * 0.5, y - h * 0.92); ctx.lineTo(x + w * 0.74, y - h * 0.92); ctx.lineTo(x + w * 0.85, y - h * 0.58); ctx.lineTo(x + w * 0.44, y - h * 0.58); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = grey(120, 0.5); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + w * 0.08, y - h * 0.44); ctx.lineTo(x + w * 0.97, y - h * 0.4); ctx.stroke();
  ctx.fillStyle = grey(8);
  for (const wx of [0.2, 0.78]) { ctx.beginPath(); ctx.arc(x + w * wx, y, h * 0.3, 0, Math.PI * 2); ctx.fill(); }
  softEllipse(ctx, x + w / 2, y + 2, w * 0.62, 6, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)');
}

function drawBackground(ctx: CanvasRenderingContext2D, t: number) {
  const wall = ctx.createLinearGradient(0, 0, 0, HORIZON);
  wall.addColorStop(0, grey(24));
  wall.addColorStop(1, grey(58));
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, HORIZON);
  ctx.strokeStyle = grey(10, 0.8);
  ctx.lineWidth = 1;
  for (let x = 32; x < W; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, HORIZON); ctx.stroke(); }
  ctx.fillStyle = grey(9);
  ctx.fillRect(W * 0.82, HORIZON - H * 0.27, 40, H * 0.27);
  ctx.strokeStyle = grey(54);
  ctx.strokeRect(W * 0.82 + 0.5, HORIZON - H * 0.27 + 0.5, 39, H * 0.27 - 1);
  const flick = 0.5 + 0.12 * Math.sin(t / 130) + (Math.sin(t / 2300) > 0.96 ? -0.3 : 0);
  ctx.fillStyle = `rgba(90,255,160,${0.55 * flick})`;
  ctx.fillRect(W * 0.82 + 12, HORIZON - H * 0.27 - 9, 16, 5);
  softEllipse(ctx, W * 0.82 + 20, HORIZON - H * 0.27 - 6, 26, 14, `rgba(90,255,160,${0.18 * flick})`, 'rgba(90,255,160,0)');
  for (const lx of LAMPS) {
    softEllipse(ctx, lx, H * 0.1, 120, 90, 'rgba(190,200,255,.5)', 'rgba(190,200,255,0)');
    ctx.fillStyle = grey(235);
    ctx.fillRect(lx - 14, H * 0.045, 28, 4);
  }
  const floor = ctx.createLinearGradient(0, HORIZON, 0, H);
  floor.addColorStop(0, grey(52));
  floor.addColorStop(1, grey(22));
  ctx.fillStyle = floor;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);
  ctx.strokeStyle = grey(70, 0.3);
  for (let i = -4; i <= 12; i++) {
    ctx.beginPath(); ctx.moveTo(W * 0.5 + (i - 4) * 6, HORIZON); ctx.lineTo((i / 8) * W, H); ctx.stroke();
  }
  for (let k = 1; k <= 7; k++) {
    const y = HORIZON + (H - HORIZON) * Math.pow(k / 7, 1.8);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(200,190,110,.22)';
  ctx.lineWidth = 2;
  ctx.setLineDash([16, 14]);
  ctx.beginPath(); ctx.moveTo(0, H * 0.74); ctx.lineTo(W, H * 0.74); ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  for (const lx of LAMPS) softEllipse(ctx, lx, H * 0.8, 120, 30, 'rgba(185,195,255,.5)', 'rgba(185,195,255,0)');
  drawCar(ctx, W * 0.03, H * 0.6);
  const pillar = ctx.createLinearGradient(W * 0.47, 0, W * 0.47 + 22, 0);
  pillar.addColorStop(0, grey(58));
  pillar.addColorStop(1, grey(26));
  ctx.fillStyle = pillar;
  ctx.fillRect(W * 0.47, 0, 22, H * 0.7);
  softEllipse(ctx, W * 0.47 + 11, H * 0.7, 24, 5, 'rgba(0,0,0,.5)', 'rgba(0,0,0,0)');
}

function drawPerson(ctx: CanvasRenderingContext2D, p: Pose) {
  const lum = p.lum;
  const nearest = LAMPS.reduce((a, b) => (Math.abs(b - p.x) < Math.abs(a - p.x) ? b : a));
  const dir = p.x >= nearest ? 1 : -1;
  softEllipse(ctx, p.x + dir * 12, GROUND + 1, 26, 5, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)');
  softEllipse(ctx, p.x, GROUND, 17, 4, 'rgba(0,0,0,.6)', 'rgba(0,0,0,0)');
  const jacket = tone(112, lum);
  const jacketFar = tone(78, lum);
  const pants = tone(72, lum);
  const pantsFar = tone(50, lum);
  const shoe = tone(38, lum);
  const rim = tone(235, lum, 0.6);
  const rimFar = tone(170, lum, 0.4);
  const w = BODY;
  limb(ctx, p.shoulder, p.elbow[1], w * 0.055, jacketFar, rimFar);
  limb(ctx, p.elbow[1], p.wrist[1], w * 0.046, jacketFar, rimFar);
  limb(ctx, p.hip, p.knee[1], w * 0.085, pantsFar, rimFar);
  limb(ctx, p.knee[1], p.ankle[1], w * 0.062, pantsFar, rimFar);
  limb(ctx, p.ankle[1], p.toe[1], w * 0.05, shoe, rimFar);
  const bagA: Pt = [p.hip[0] + (p.shoulder[0] - p.hip[0]) * 0.35 - w * 0.085, p.hip[1] + (p.shoulder[1] - p.hip[1]) * 0.35];
  const bagB: Pt = [p.hip[0] + (p.shoulder[0] - p.hip[0]) * 0.92 - w * 0.085, p.hip[1] + (p.shoulder[1] - p.hip[1]) * 0.92];
  limb(ctx, bagA, bagB, w * 0.13, tone(40, lum), rimFar);
  limb(ctx, p.hip, p.shoulder, w * 0.17, jacket, rim);
  limb(ctx, p.hip, p.knee[0], w * 0.088, pants, rim);
  limb(ctx, p.knee[0], p.ankle[0], w * 0.064, pants, rim);
  limb(ctx, p.ankle[0], p.toe[0], w * 0.052, shoe, rim);
  ctx.fillStyle = tone(120, lum);
  ctx.fillRect(p.shoulder[0] - 1.2, p.shoulder[1] - w * 0.04, 2.4, w * 0.04);
  ctx.fillStyle = tone(30, lum);
  ctx.beginPath(); ctx.arc(p.head[0], p.head[1], p.headR * 1.08, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = tone(150, lum, 0.55);
  ctx.beginPath(); ctx.ellipse(p.head[0] + p.headR * 0.38, p.head[1] + p.headR * 0.12, p.headR * 0.58, p.headR * 0.72, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = rim;
  ctx.beginPath(); ctx.arc(p.head[0] - p.headR * 0.2, p.head[1] - p.headR * 0.55, p.headR * 0.5, Math.PI, Math.PI * 1.9); ctx.lineWidth = 1; ctx.strokeStyle = rim; ctx.stroke();
  limb(ctx, p.shoulder, p.elbow[0], w * 0.058, jacket, rim);
  limb(ctx, p.elbow[0], p.wrist[0], w * 0.048, jacket, rim);
  ctx.fillStyle = tone(140, lum);
  ctx.beginPath(); ctx.arc(p.wrist[0][0], p.wrist[0][1] + 1, w * 0.026, 0, Math.PI * 2); ctx.fill();
}

function drawTracking(ctx: CanvasRenderingContext2D, p: Pose, tm: number, done: boolean) {
  const col = done ? 'rgba(120,255,190,.8)' : 'rgba(176,156,255,.85)';
  const line = done ? 'rgba(120,255,190,.4)' : 'rgba(176,156,255,.45)';
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  const x0 = Math.max(0, walkerX(WALK_IN));
  ctx.beginPath(); ctx.moveTo(x0, GROUND + 7); ctx.lineTo(Math.min(W, p.x), GROUND + 7); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = line;
  const bones: [Pt, Pt][] = [
    [p.head, p.shoulder], [p.shoulder, p.hip],
    [p.hip, p.knee[0]], [p.knee[0], p.ankle[0]], [p.hip, p.knee[1]], [p.knee[1], p.ankle[1]],
    [p.shoulder, p.elbow[0]], [p.elbow[0], p.wrist[0]], [p.shoulder, p.elbow[1]], [p.elbow[1], p.wrist[1]],
  ];
  ctx.beginPath();
  for (const [a, b] of bones) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
  ctx.stroke();
  ctx.fillStyle = col;
  const joints: Pt[] = [p.head, p.shoulder, p.hip, ...p.knee, ...p.ankle, ...p.elbow, ...p.wrist];
  const pulse = 1.6 + 0.5 * Math.sin(tm / 160);
  for (const [jx, jy] of joints) { ctx.beginPath(); ctx.arc(jx, jy, pulse, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

export interface SceneInfo { box: Box | null; acq: number; conf: number; visible: boolean }

export class CctvRenderer {
  private noise: HTMLCanvasElement[] = [];
  private lines: CanvasPattern | null = null;
  private box: Box | null = null;
  private acqStart = -1;

  constructor(private ctx: CanvasRenderingContext2D) {
    for (let n = 0; n < 4; n++) {
      const c = document.createElement('canvas');
      c.width = 192; c.height = 120;
      const g = c.getContext('2d');
      if (!g) continue;
      const img = g.createImageData(192, 120);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = Math.random() * 42;
      }
      g.putImageData(img, 0, 0);
      this.noise.push(c);
    }
    const s = document.createElement('canvas');
    s.width = 1; s.height = 2;
    const sg = s.getContext('2d');
    if (sg) { sg.fillStyle = 'rgba(0,0,0,.24)'; sg.fillRect(0, 1, 1, 1); this.lines = ctx.createPattern(s, 'repeat'); }
  }

  render(t: number, dt: number, done: boolean, snap: boolean): SceneInfo {
    const ctx = this.ctx;
    const tm = sceneTime(t);
    const pose = computePose(tm);
    ctx.clearRect(0, 0, W, H);
    drawBackground(ctx, tm);
    drawPerson(ctx, pose);

    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    if (this.noise.length) {
      ctx.globalAlpha = 0.5;
      const n = this.noise[Math.floor(Math.random() * this.noise.length)];
      ctx.drawImage(n, -Math.random() * 6, -Math.random() * 6, W + 6, H + 6);
      ctx.globalAlpha = 1;
    }
    const flicker = Math.random() * 0.025;
    ctx.fillStyle = `rgba(190,200,255,${flicker})`;
    ctx.fillRect(0, 0, W, H);

    const bounds = poseBounds(pose);
    const visible = pose.x > -0.04 * W && pose.x < 1.04 * W;
    let info: SceneInfo = { box: null, acq: 0, conf: 0, visible };
    if (visible) {
      if (this.acqStart < 0) this.acqStart = tm;
      const acq = snap ? 1 : clamp01((tm - this.acqStart) / 550);
      const k = snap ? 1 : 1 - Math.exp(-dt / 1000 * 14);
      this.box = this.box && !snap ? { x: this.box.x + (bounds.x - this.box.x) * k, y: this.box.y + (bounds.y - this.box.y) * k, w: this.box.w + (bounds.w - this.box.w) * k, h: this.box.h + (bounds.h - this.box.h) * k } : bounds;
      const e = 1 + (1 - acq) * 0.9;
      const cx = this.box.x + this.box.w / 2;
      const cy = this.box.y + this.box.h / 2;
      const bw = this.box.w * e;
      const bh = this.box.h * e;
      info = { box: { x: (cx - bw / 2) / W, y: (cy - bh / 2) / H, w: bw / W, h: bh / H }, acq, conf: Math.round(95 + 2.4 * Math.sin(tm / 420)), visible };
      drawTracking(ctx, pose, tm, done);
    } else {
      this.box = null;
      this.acqStart = -1;
    }

    if (!snap && t % 3100 < 90) {
      const y = Math.floor((t * 7) % (H - 14));
      ctx.drawImage(ctx.canvas, 0, y, W, 12, t % 2 ? 3 : -3, y, W, 12);
    }
    if (this.lines) { ctx.fillStyle = this.lines; ctx.fillRect(0, 0, W, H); }
    return info;
  }
}
