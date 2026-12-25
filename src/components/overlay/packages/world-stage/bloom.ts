/**
 * The rose in bloom, behind something large: closed near its middle, further
 * out its petals come loose, shrink and fly off. No petal is see-through:
 * behind it is a video, not a page.
 *
 * It is painted in a few pictures, each some rings of it, which open one after
 * the other.
 */
import { mix } from "../shared";
import { box, clear, fill, gradient, radial, SHADE, type Pen, type Place } from "./paint";
import { along, chance, drawRose, runInk, smooth, type Ink, type Petal } from "./rose";
import type { Theme } from "./theme";

export interface Bloom {
  x: number;
  y: number;
  petals: number;
  radius: number;
  /** How far from the middle petals begin to come loose, and how far out the last ones are. */
  loose: number;
  to: number;
  /** What a loose one does at the most: how far it flies and falls, how far it turns, how much smaller it gets. */
  fly?: number;
  fall?: number;
  turn?: number;
  shrink?: number;
  /** 0 to 1: how many of the loose ones are missing. */
  thin?: number;
  lit: string;
  shade: string;
  /** What covers its middle: the run of hues begins at the edge of that, px. */
  core?: number;
  /** Petals that lie higher than this are left out. */
  ceiling?: number;
  /** It rises like the sun: narrow at the top, wide along the horizon. */
  dawn?: boolean;
}

/** The rings `from` to `to` of a bloom, on a soft shadow. */
export function drawBloom(g: Pen, b: Bloom, [from, to]: readonly [number, number], place: Place): void {
  const ink = runInk(b.lit, b.shade);
  const core = b.core ?? 0;
  const off = (p: Petal) => {
    const part = smooth(b.loose, b.to, p.far);
    const far = part * (b.fly ?? 40) * (0.7 + 0.6 * p.chance(1));
    return {
      size: 1 - part * (b.shrink ?? 0.55) * (1 + (p.chance(5) - 0.5) * 0.7),
      x: Math.cos(p.angle) * far,
      y: Math.sin(p.angle) * far + (b.fall ?? 0) * part * part,
      turn: part * (p.chance(2) - 0.5) * (b.turn ?? 0.5),
    };
  };
  onShadow(g, () =>
    drawRose(g, {
      ...b,
      from,
      to: to + 2,
      box: [place[0], place[1], place[0] + place[2], place[1] + place[3]],
      edge: { width: 1.3, alpha: 0.7 },
      veins: 3,
      loose: off,
      paint: (p) => {
        const part = smooth(b.loose, b.to, p.far);
        if (p.far > b.to || (part > 0.3 && p.chance(3) < (part - 0.3) * (b.thin ?? 0.8))) return null;
        if (b.ceiling !== undefined && p.y + off(p).y < b.ceiling) return null;
        if (b.dawn && p.far > b.loose + 460 * smooth(0.52, 0.96, Math.abs(Math.cos(p.angle)))) return null;
        return { ink, at: Math.min(1, Math.max(0, (1.12 * (p.far - core)) / (b.to - core))), more: 0.1 };
      },
    }),
  );
}

/** What `draw` paints, with the shadow of all of it together under it. */
function onShadow(g: Pen, draw: () => void): void {
  draw();
  const { a: scale } = g.getTransform();
  const drawn = document.createElement("canvas");
  drawn.width = g.canvas.width;
  drawn.height = g.canvas.height;
  drawn.getContext("2d")?.drawImage(g.canvas, 0, 0);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "destination-over";
  g.shadowColor = clear(SHADE, 0.5);
  g.shadowBlur = 18 * scale;
  g.shadowOffsetY = 5 * scale;
  g.drawImage(drawn, 0, 0);
  g.restore();
}

/** Petals close to the camera, out of focus: middle, length, width, turned by, place on the run of hues. */
export function drawNear(g: Pen, petals: ReadonlyArray<readonly [x: number, y: number, long: number, wide: number, degrees: number, at: number]>, { lit, shade }: { lit: string; shade: string }): void {
  const ink: Ink = runInk(lit, shade);
  for (const [x, y, long, wide, degrees, at] of petals) {
    const turn = (degrees * Math.PI) / 180;
    const towards = Math.sin(turn) * 0.42 - Math.cos(turn) * 0.91;
    g.save();
    g.filter = "blur(5px)";
    g.translate(x, y);
    g.rotate(turn);
    for (const half of [1, -1]) {
      const light = 0.5 + 0.5 * towards * half;
      g.fillStyle = gradient(g, long / 2, 0, -long / 2, 0, `${ink(at, light)} 0%, ${ink(at - 0.1, light * 0.75)} 100%`);
      g.fill(new Path2D(`M${-long / 2} 0Q${-long * 0.2} ${half * wide * 0.62} ${long * 0.06} ${half * wide * 0.5}Q${long * 0.34} ${half * wide * 0.34} ${long / 2} 0Z`));
    }
    g.restore();
  }
}

/** The picture turns to night behind an event, with a light where the rose opens. `rays`: beams out of it. */
export function drawNight(g: Pen, c: Theme, light: { x: number; y: number; reach: number; run: string }, rays: boolean): void {
  const all = box(0, 0, 1920, 1080);
  fill(g, all, radial(g, 960, 450, 1180, `${clear(c.night1, 0.78)} 0%, ${clear(c.night2, 0.92)} 55%, ${clear(c.night3, 1)} 100%`));
  drawRose(g, { x: 960, y: 500, petals: 40, radius: 1500, from: 1, box: [0, 0, 1920, 1080], paint: () => ({ ink: (_, l) => mix(c.fold2, c.fold1, l), alpha: 0.055 }) });
  fill(g, all, radial(g, light.x, light.y, light.reach, light.run));
  if (!rays) return;
  const beam = along(`${mix(c.blaze1, "#ffffff", 0.45)} 0%, ${mix(c.blaze1, c.blaze2, 0.6)} 60%, ${c.blaze2} 100%`);
  g.fillStyle = radial(g, light.x, light.y, 1250, `${clear(beam(0), 0.8)} 20%, ${clear(beam(0.6), 0.42)} 60%, ${clear(beam(1), 0)} 100%`);
  for (let i = 0; i < 46; i++) {
    const angle = ((i + chance(i, 7, 3) * 0.8) / 46) * 2 * Math.PI;
    const wide = 0.008 + chance(i, 7, 4) * 0.03;
    const point = (at: number, r: number) => `${light.x + Math.cos(at) * r} ${light.y + Math.sin(at) * r}`;
    g.globalAlpha = 0.2 + chance(i, 7, 5) * 0.7;
    g.fill(new Path2D(`M${point(angle, 200)}L${point(angle - wide, 1600)}L${point(angle + wide, 1600)}Z`));
  }
  g.globalAlpha = 1;
}
