/**
 * What an event is made of: a wave of silk over the whole picture, the word
 * standing in it (its folds behind, its last fold over the word's foot), the
 * ball that has set it off. All painted once, each on a canvas of its own,
 * and then moved as they are.
 */

import type { Dye } from "./colours";
import { contrast, lchOf } from "../shared";
import { fall, flag, light, outline, rim, shade, shadow, silk, threads, trace, turned, veil, type Cloth, type Ctx, type Folds, type Shape } from "./paint";

const WHITE = "#ffffff";
const NIGHT = "#030818";
const TAU = 2 * Math.PI;

/** Where the ball goes: a six up and away to the right, a wicket down the other way, a four along the ground. */
export type Way = "up" | "down" | "along";

/** The fold in front begins here: the word stands behind it. */
const FRONT = 0.62;

/** How high thread `p` hangs at `u` (0 at the left edge, 1 at the right). */
const HANG: Record<Way, (u: number, p: number) => number> = {
  up: (u, p) => {
    const s = 1 / (1 + Math.exp(-9.5 * (u - 0.17)));
    return 868 - 330 * s + (p - 0.5) * (236 + 424 * s * (1 - 0.12 * u)) + 36 * Math.sin(TAU * (u * 0.9 + 0.42)) + 38 * Math.sin(TAU * (u * 1.35 + p * 0.75 + 0.05)) - 120 * (u - 0.45) * (1 - 0.7 * p) - 60 * p * p * Math.max(0, 1 - u * 2.2);
  },
  down: (u, p) => {
    const v = 1 - u;
    const s = 1 / (1 + Math.exp(-9 * (v - 0.19)));
    return 862 - 330 * s + (p - 0.5) * (240 + 400 * s) + 40 * Math.sin(TAU * (v * 0.95 + 0.4)) + 36 * Math.sin(TAU * (v * 1.3 + p * 0.75 + 0.07)) - 110 * (v - 0.45) * (1 - 0.7 * p) - 70 * p * p * Math.max(0, 1 - v * 2.2);
  },
  along: (u, p) => 812 + (p - 0.5) * (196 - 40 * u) + 14 * Math.sin(TAU * (u * 0.8 + 0.1)) + 12 * Math.sin(TAU * (u * 1.3 + p * 0.6 + 0.2)) - 46 * (u - 0.4),
};

const X0 = -80;
const X1 = 2000;
const cloths = Object.fromEntries(Object.entries(HANG).map(([way, y]) => [way, flag(y, X0, X1)])) as Record<Way, Cloth>;
/** Of the front fold's edge at `x`. */
export const edgeAt = (way: Way, x: number) => HANG[way]((x - X0) / (X1 - X0), FRONT);

const FOLDS: Folds = [
  [0, 0.2, 0.12, 0.18, 0.1, 0.16], [0.035, 0.08, 0.03, 0.08, 0.02, 0.06], [0.15, -0.1, -0.12, -0.04, -0.1, -0.08],
  [0.15001, 0.1, 0.17, 0.12, 0.18, 0.1], [0.27, 0, 0.02, 0.03, 0.04, 0], [0.38, -0.15, -0.12, -0.1, -0.12, -0.14],
  [0.38001, 0.14, 0.1, 0.2, 0.1, 0.16], [0.5, 0, -0.02, 0.05, 0, 0.02], [0.62, -0.16, -0.14, -0.08, -0.14, -0.12],
  [0.62001, 0.1, 0.16, 0.12, 0.18, 0.1], [0.74, -0.03, 0.02, 0, 0.03, -0.02], [0.86, -0.16, -0.14, -0.12, -0.14, -0.16],
  [0.86001, 0.06, 0.12, 0.08, 0.12, 0.06], [1, -0.2, -0.18, -0.2, -0.16, -0.2],
];

/** Light that runs along under a seam, from `a` over the middle to `b`. */
function sheen(ctx: Ctx, cloth: Cloth, rows: ReadonlyArray<readonly [p: number, a: number, b: number, part: number]>) {
  for (const [p, a, b, part] of rows) {
    const g = ctx.createLinearGradient(a, 0, b, 0);
    for (const [at, o] of [[0, 0], [0.5, part], [1, 0]] as const) g.addColorStop(at, veil(WHITE, o));
    threads(ctx, cloth, [{ p, width: 5, colour: g }]);
  }
}

const area = (cloth: Cloth, from: number, to: number) => {
  const path = new Path2D();
  trace(path, cloth(from));
  trace(path, turned(cloth(to)), true);
  path.closePath();
  return path;
};

interface WaveInk {
  way: Way;
  dye: Dye;
}

/** The folds of this silk. Yellow has little room up to white: its light is held back, or it would be striped. */
function foldsOf({ silk }: Dye, change = (v: number) => v): Folds {
  const { l, c } = lchOf(silk);
  const most = l > 0.8 && c > 0.05 ? 0.4 : 1;
  return FOLDS.map(([p, ...tones]) => [p, ...tones.map(change).map((v) => (v > 0 ? v * most : v))] as const);
}

/** The folds behind the word. */
export function paintRear(ctx: Ctx, { way, dye }: WaveInk) {
  const cloth = cloths[way];
  shadow(ctx, area(cloth, 0, FRONT), 0.6, 3);
  const [white, hold] = [dye.on === WHITE, contrast(dye.silk, dye.on)];
  // They lie deeper than the front one: the word stands out from them, whatever their colour.
  const deep = (v: number) => (white ? v * (v > 0 ? 0.55 : 1) - 0.035 - Math.max(0, 6.6 - hold) * 0.034 : v * (v < 0 ? (hold > 9 ? 0.7 : 0.35) : 1));
  silk(ctx, { cloth, folds: foldsOf(dye, deep), colour: dye.silk, light: [X0, 0, X1, 0], steps: 104, to: FRONT + 0.05 });
  sheen(ctx, cloth, [[0.012, 500, 1500, 0.75], [0.161, 900, 1900, 0.5], [0.391, 100, 900, 0.5]]);
  threads(ctx, cloth, [[0, 5], [0.15, 3.6], [0.38, 3.4]].map(([p, width]) => ({ p: p!, width: width!, colour: dye.trim })));
}

/** The fold in front of it. */
export function paintFront(ctx: Ctx, { way, dye }: WaveInk) {
  const cloth = cloths[way];
  shadow(ctx, area(cloth, FRONT + 0.1, 1), 0.6, 3);
  // What it throws on the word behind it.
  ctx.save();
  ctx.translate(0, -26);
  shadow(ctx, area(cloth, FRONT, 0.9), 0.34, 0.4);
  ctx.restore();
  silk(ctx, { cloth, folds: foldsOf(dye), colour: dye.silk, light: [X0, 0, X1, 0], steps: 56, from: FRONT });
  sheen(ctx, cloth, [[FRONT + 0.012, 500, 1900, 0.8], [0.872, 800, 1900, 0.5]]);
  threads(ctx, cloth, [
    { p: FRONT, width: 3.6, colour: dye.trim },
    { p: 0.86, width: 2.6, colour: dye.trim },
    { p: 1, width: 3.4, colour: shade(dye.silk, -0.2) },
  ]);
}

/** All of the picture above the front fold's edge (and a hand's breadth under it): where what rises from behind the wave is to be seen. */
export function above(way: Way): string {
  const line = cloths[way](FRONT).map((v, i) => Math.round(i % 2 ? v + 40 : v));
  const curves: string[] = [];
  for (let i = 2; i < line.length; i += 6) curves.push(line.slice(i, i + 6).join(" "));
  return `M${X0} -400L${line[0]} ${line[1]}C${curves.join("C")}L${X1} -400Z`;
}

/** Around a photo: what it throws on the wave, and the light along its edge. */
export function paintFrame(ctx: Ctx, { shape, over }: { shape: Shape; over: boolean }) {
  const path = new Path2D(outline(shape));
  if (!over) return shadow(ctx, path, 0.55, 2);
  ctx.clip(path);
  ctx.fillStyle = fall(ctx, shape.y, shape.h, [[0, veil(WHITE, 0.16)], [0.2, veil(WHITE, 0)], [0.6, veil(NIGHT, 0)], [1, veil(NIGHT, 0.75)]]);
  ctx.fill(path);
  rim(ctx, path, shape, { rim: [0.95, 0.6, 0.4, 0.3] });
}

// ---- the word --------------------------------------------------------------------

export interface WordInk extends WaveInk {
  text: string;
  /** From here to there, and so high at the most (its capitals). */
  x0: number;
  x1: number;
  high: number;
}

const CAPS = 0.729;
const WIDTHS: CanvasFontStretch[] = ["expanded", "semi-expanded", "normal", "semi-condensed", "condensed"];
const LEAN = 0.13;

const sheet = (w: number, h: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  return canvas.getContext("2d", { willReadFrequently: true })!;
};

/** One line of the word as large as its place allows: the widest letters that reach the height, and a long one stretched a little. */
function fit(ctx: Ctx, family: string, text: string, width: number, high: number) {
  let best = { size: 0, stretch: WIDTHS[0]!, wide: 0 };
  for (const stretch of WIDTHS) {
    ctx.font = `850 100px ${family}`;
    ctx.fontStretch = stretch;
    const wide = ctx.measureText(text).width / 100;
    const size = Math.min(high / CAPS, width / (wide + LEAN * CAPS));
    if (size > best.size * 1.04) best = { size, stretch, wide: wide * size };
  }
  const tall = Math.min(1.25, high / (best.size * CAPS));
  return { ...best, tall, cap: best.size * CAPS * tall };
}

/** In two lines where that makes it larger: "Five / wickets", "Hat- / trick". */
function linesOf(ctx: Ctx, family: string, text: string, width: number, high: number): string[] {
  const parts = text.split(/(?<=-)|\s+/);
  if (parts.length < 2) return [text];
  const join = (words: string[]) => words.join(" ").replace(/- /g, "-");
  const cuts = parts.slice(1).map((_, i) => [join(parts.slice(0, i + 1)), join(parts.slice(i + 1))]);
  const size = (lines: string[]) => Math.min(...lines.map((l) => fit(ctx, family, l, width, lines.length > 1 ? high * 0.47 : high).cap)) * (lines.length > 1 ? 1.7 : 1);
  return [[text], ...cuts].reduce((a, b) => (size(b) > size(a) ? b : a));
}

/** All of a picture in one colour. */
function tinted(picture: HTMLCanvasElement, colour: string | CanvasGradient) {
  const out = sheet(picture.width, picture.height);
  out.drawImage(picture, 0, 0);
  out.globalCompositeOperation = "source-in";
  out.fillStyle = colour;
  out.fillRect(0, 0, picture.width, picture.height);
  return out.canvas;
}

/** Of the word's face from its head down: a broad reflection that ends half way, and the lower third in its own shade. */
const FACE = {
  white: [[0, "#ffffff"], [0.3, "#f4f7fd"], [0.47, "#ffffff"], [0.475, "#dde4f1"], [0.68, "#cdd6e7"], [1, "#8d9bbb"]],
  ink: [[0, "#33438c"], [0.3, "#1c2961"], [0.47, "#3a4b98"], [0.475, "#121c4b"], [0.68, "#0b1338"], [1, "#04071c"]],
} as const;

/**
 * The word: porcelain (ink on a light silk) as thick as a hand in the side's
 * colour, leaning, and standing on the wave: its foot follows the front
 * fold's edge, and it grows with the way the ball takes.
 */
export function paintWord(ctx: Ctx, { way, dye, text, x0, x1, high }: WordInk) {
  const family = getComputedStyle(ctx.canvas).fontFamily;
  const { a: scale, e, f } = ctx.getTransform();
  const flat = sheet((x1 - x0 + 120) * scale, high * 1.5 * scale);
  const lines = way === "along" ? [text.toUpperCase()] : linesOf(flat, family, text.toUpperCase(), x1 - x0, high);
  const white = dye.on === WHITE;
  const body = lchOf(dye.silk).l > 0.9 ? dye.trim : dye.silk;
  const rise = way === "up" ? 0.15 : way === "down" ? -0.12 : 0.04;
  let [foot, sunk] = [0, 0];
  for (const line of [...lines].reverse()) {
    const { size, stretch, tall, cap } = fit(flat, family, line, x1 - x0, lines.length > 1 ? high * 0.47 : high);
    // A tenth of the lowest line is behind the wave, no more.
    sunk ||= cap * 0.09;
    const head = cap + 30;
    flat.setTransform(1, 0, 0, 1, 0, 0);
    flat.clearRect(0, 0, flat.canvas.width, flat.canvas.height);
    flat.setTransform(scale, 0, -LEAN * tall * scale, tall * scale, 20 * scale, head * scale);
    flat.font = `850 ${size}px ${family}`;
    flat.fontStretch = stretch;
    flat.fillText(line, 0, 0);

    /** Bent along the wave: in narrow pieces, each as steep as the wave is there. */
    const bent = (picture: HTMLCanvasElement) => {
      const out = sheet(ctx.canvas.width, ctx.canvas.height);
      const at = (c: number) => {
        const x = x0 - 20 + c / scale;
        const k = 1 + rise * ((x - x0) / (x1 - x0) - (rise > 0 ? 1 : 0));
        return { k, y: (edgeAt(way, Math.min(1960, x)) + sunk - (foot + head) * k) * scale + f };
      };
      for (let c = 0; c < picture.width; c += 6) {
        const [here, next] = [at(c), at(c + 6)];
        out.setTransform(1, (next.y - here.y) / 6, 0, here.k, (x0 - 20) * scale + c + e, here.y);
        out.drawImage(picture, c, 0, 6, picture.height, 0, 0, 6, picture.height);
      }
      return out.canvas;
    };
    const put = (picture: HTMLCanvasElement, dx: number, dy: number) => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, dx * scale, dy * scale);
      ctx.drawImage(picture, 0, 0);
      ctx.restore();
    };

    const shape = bent(flat.canvas);
    const thick = Math.max(10, cap * 0.075);
    const [dark, lit] = [-0.27, -0.13].map((tone) => tinted(shape, shade(body, white ? tone : tone - 0.08)));
    ctx.save();
    ctx.shadowColor = veil(NIGHT, 0.6);
    ctx.shadowBlur = 34 * scale;
    ctx.shadowOffsetY = 22 * scale;
    put(dark!, -thick * 0.42, thick);
    ctx.restore();
    for (let i = thick; i > 3; i -= 2) put(i > thick * 0.45 ? dark! : lit!, -i * 0.42, i);
    put(tinted(shape, dye.trim), -1.4, 3.2);
    put(tinted(shape, WHITE), 0, -2);
    flat.setTransform(1, 0, 0, 1, 0, 0);
    put(bent(tinted(flat.canvas, fall(flat, 30 * scale, cap * scale, FACE[white ? "white" : "ink"]))), 0, 0);
    foot += cap * 1.13;
  }
}

// ---- the ball --------------------------------------------------------------------

type Point = readonly [number, number, number];

/** A white ball as if it turned: its seam runs around it, stitched in `thread`. */
export function paintBall(ctx: Ctx, { x, y, r, thread }: { x: number; y: number; r: number; thread: string }) {
  const [a, b, c]: Point = [0.85, 0.3, 0.43];
  const flat = Math.hypot(a, b);
  const at = (t: number, d: number): Point => {
    const [u, v, n] = [100 * Math.cos(d) * Math.cos(t), 100 * Math.cos(d) * Math.sin(t), 100 * Math.sin(d)];
    // Two directions along the seam, one across it.
    return [(u * b) / flat + (v * a * c) / flat + n * a, (-u * a) / flat + (v * b * c) / flat + n * b, -v * flat + n * c];
  };
  const stroke = (width: number, colour: string, path: Path2D) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke(path);
  };
  const around = (d: number) => {
    const path = new Path2D();
    let on = false;
    for (let i = 0; i <= 120; i++) {
      const [px, py, pz] = at((i / 60) * Math.PI, d);
      if (pz > 0) path[on ? "lineTo" : "moveTo"](px, py);
      on = pz > 0;
    }
    return path;
  };
  const whole = new Path2D();
  whole.arc(0, 0, 100, 0, TAU);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 100, r / 100);
  shadow(ctx, whole, 0.5, 2);
  ctx.fillStyle = light(ctx, 0, 0, 104, [[0, WHITE], [0.42, "#f1f4f9"], [0.75, "#b9c4d7"], [1, "#5c6988"]], [-34, -56]);
  ctx.fill(whole);
  ctx.save();
  ctx.clip(whole);
  stroke(15, veil("#7785a3", 0.3), around(0));
  stroke(11, "#e6eaf2", around(-0.012));
  for (const d of [0.05, -0.075]) stroke(1.6, "#8794b0", around(d));
  ctx.lineCap = "round";
  for (const [d0, d1] of [[0.075, 0.13], [-0.1, -0.155], [0.17, 0.22], [-0.195, -0.245]] as const) {
    const path = new Path2D();
    for (let i = 0; i < 46; i++) {
      const [p, q] = [at((i / 46) * TAU, d0), at((i / 46) * TAU + 0.05, d1)];
      if (p[2] < 6 || q[2] < 6) continue;
      path.moveTo(p[0], p[1]);
      path.lineTo(q[0], q[1]);
    }
    stroke(3, thread, path);
  }
  ctx.restore();
  ctx.fillStyle = light(ctx, -34, -58, 58, [[0, veil(WHITE, 0.95)], [1, veil(WHITE, 0)]]);
  ctx.fill(whole);
  ctx.restore();
}

/** The burst where it leaves: a white heart, rays, and a glow in the side's colour. */
export function paintBurst(ctx: Ctx, { r, colour }: { r: number; colour: string }) {
  ctx.translate(r, r);
  ctx.fillStyle = light(ctx, 0, 0, r, [[0, veil(shade(colour, 0.25), 0.85)], [0.4, veil(shade(colour, 0.12), 0.35)], [1, veil(colour, 0)]]);
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  for (let i = 0; i < 26; i++) {
    // Uneven, and the same every time.
    const [turn, long, wide] = [i * 2.399, 0.42 + 0.56 * ((i * 0.618) % 1), 0.008 + 0.014 * ((i * 0.381) % 1)];
    ctx.save();
    ctx.rotate(turn);
    const g = ctx.createLinearGradient(0, 0, r * long, 0);
    g.addColorStop(0, veil(WHITE, 0.95));
    g.addColorStop(0.35, veil(WHITE, 0.4));
    g.addColorStop(1, veil(WHITE, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r * wide);
    ctx.lineTo(r * long, 0);
    ctx.lineTo(0, r * wide);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = light(ctx, 0, 0, r * 0.34, [[0, WHITE], [0.35, veil(WHITE, 0.8)], [1, veil(WHITE, 0)]]);
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
}

/** The lines of the air behind it, all of them running into the ball. */
export function paintTrail(ctx: Ctx, { from, over, to, r }: { from: readonly [number, number]; over: readonly [number, number, number, number]; to: readonly [number, number]; r: number }) {
  const g = ctx.createLinearGradient(from[0], 0, to[0], 0);
  g.addColorStop(0, veil(WHITE, 0));
  g.addColorStop(1, veil(WHITE, 0.85));
  for (let i = 0; i < 6; i++) {
    const k = (i / 5 - 0.5) * 1.5 * r;
    ctx.beginPath();
    ctx.moveTo(from[0], from[1] + k * 0.12);
    ctx.bezierCurveTo(over[0], over[1] + k * 0.5, over[2], over[3] + k * 0.8, to[0], to[1] + k);
    ctx.lineWidth = 1.6 + (i % 3) * 0.9;
    ctx.strokeStyle = g;
    ctx.stroke();
  }
}
