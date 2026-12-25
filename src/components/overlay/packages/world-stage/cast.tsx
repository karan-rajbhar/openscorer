"use client";

/**
 * Words as large as the picture allows (6, WICKET, FOUR): cast letters with a
 * polished edge and a thick side. They are painted, so that they take the
 * colours of the day and any word a producer gives a milestone.
 */
import { useEffect, useState } from "react";
import { mix } from "../shared";
import { Art, clear, gradient, metal, radial, relief, SEAM, type Pen } from "./paint";
import { along } from "./rose";
import { useTheme, type Theme } from "./theme";

/** A capital's height and a line's, of the size of the letters. */
const CAP = 0.729;
const LINE = 0.86;

interface Words {
  /** One or two. */
  lines: readonly string[];
  /** Their middle, and where the last line stands. */
  x: number;
  y: number;
  /** They are as large as this allows. */
  width: number;
  height: number;
  /** How thick they are, px, and the hues of their side; without them the look's. */
  deep: number;
  side?: string;
}

/** A sheet as large as what is painted, to cut something out of before it is laid on. */
function sheet(g: Pen, draw: (on: Pen) => void): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = g.canvas.width;
  canvas.height = g.canvas.height;
  const on = canvas.getContext("2d");
  if (on) {
    on.setTransform(g.getTransform());
    draw(on);
  }
  return canvas;
}

function lay(g: Pen, on: HTMLCanvasElement, alpha = 1): void {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = alpha;
  g.drawImage(on, 0, 0);
  g.restore();
}

function paintCast(g: Pen, { lines, x, y, width, height, deep, side = "", c }: Words & { c: Theme }): void {
  const family = getComputedStyle(g.canvas).fontFamily;
  const figures = /^\d+$/.test(lines.join(""));
  const set = (on: Pen, size: number) => {
    on.font = `900 ${size}px ${family}`;
    on.fontStretch = figures ? "semi-expanded" : "condensed";
    on.textAlign = "center";
    on.lineJoin = "round";
  };
  set(g, 100);
  const widest = Math.max(...lines.map((text) => g.measureText(text).width));
  const size = Math.min((width / widest) * 100, height / (CAP + LINE * (lines.length - 1)));
  const rows = lines.map((text, i) => ({ text, foot: y - (lines.length - 1 - i) * size * LINE }));
  const top = rows[0]!.foot - size * CAP;
  const write = (on: Pen, dx = 0, dy = 0) => rows.forEach(({ text, foot }) => on.fillText(text, x + dx, foot + dy));
  const edge = (on: Pen, dx = 0, dy = 0) => rows.forEach(({ text, foot }) => on.strokeText(text, x + dx, foot + dy));
  set(g, size);

  // Its shadow alone: the letters that throw it are far outside.
  const { a: scale } = g.getTransform();
  g.save();
  g.shadowColor = clear(c.night3, 0.85);
  g.shadowBlur = 44 * scale;
  g.shadowOffsetX = 6000 * scale;
  g.shadowOffsetY = (deep + 14) * scale;
  g.lineWidth = size * 0.04;
  edge(g, -6000);
  g.restore();

  // The side, from the face down.
  const hue = along(side || c.side);
  g.strokeStyle = SEAM;
  g.lineWidth = Math.max(6, size * 0.013);
  edge(g, 0, deep);
  for (let i = deep; i > 0; i--) {
    g.fillStyle = hue(i / deep);
    write(g, 0, i);
  }

  // A polished edge around the face.
  const rim = Math.max(2.5, size * 0.006);
  g.lineWidth = 2 * rim;
  g.strokeStyle = metal(g, top, y - top);
  edge(g);

  const shade = mix(c.silk, c.glow, 0.35);
  lay(
    g,
    sheet(g, (on) => {
      set(on, size);
      for (const { text, foot } of rows) {
        on.fillStyle = gradient(on, 0, foot - size * CAP, 0, foot, `#ffffff 0%, #ffffff 30%, ${mix("#ffffff", shade, 0.28)} 60%, ${mix("#ffffff", shade, 0.92)} 90%, ${mix("#ffffff", shade, 0.66)} 100%`);
        on.fillText(text, x, foot);
      }
      on.globalCompositeOperation = "source-atop";
      relief(on, [x - width / 2, top, width, y - top], { at: [x, (top + y) / 2], radius: Math.max(size * 1.1, width * 0.7), petals: 28, alpha: 0.13, lit: "#ffffff", shade });
      // One broad reflection, that ends in a clean curve.
      on.fillStyle = gradient(on, 0, top, 0, top + (y - top) * 0.62, "#ffffffd9 0%, #ffffff4d 100%");
      on.beginPath();
      on.ellipse(x - width * 0.12, top - (y - top) * 0.32, Math.max(width * 0.72, size * 0.62), (y - top) * 0.86, -0.1, 0, 2 * Math.PI);
      on.fill();
    }),
  );

  // The bevel: the light falls on the edges that look up, the others lie in the shade.
  const bevel = Math.max(3, size * 0.0135);
  const facet = (dx: number, dy: number, colour: string) =>
    sheet(g, (on) => {
      set(on, size);
      on.fillStyle = colour;
      write(on);
      on.globalCompositeOperation = "destination-out";
      write(on, dx, dy);
    });
  lay(g, facet(-bevel * 0.45, -bevel, mix(shade, c.night1, 0.35)), 0.8);
  lay(g, facet(bevel * 0.45, bevel, "#ffffff"));

  // And one place on the edge that catches it.
  g.save();
  g.shadowColor = "#ffffff";
  g.shadowBlur = 16 * scale;
  g.lineWidth = rim * 1.5;
  for (const [dx, at, reach] of [[-0.34, top, 0.4], [0.4, y, 0.26]] as const) {
    g.strokeStyle = radial(g, x + (width * dx) / (figures ? 2 : 1), at, size * reach, "#ffffff 0%, #ffffff00 100%");
    edge(g);
  }
  g.restore();
}

/** Counts how often letters have arrived: what is painted with them is painted anew. */
function useLetters(): number {
  const [times, setTimes] = useState(0);
  useEffect(() => {
    const more = () => setTimes((n) => n + 1);
    document.fonts?.addEventListener?.("loadingdone", more);
    return () => document.fonts?.removeEventListener?.("loadingdone", more);
  }, []);
  return times;
}

/** For a screen reader the word is written beside it. */
export function Cast({ className, ...words }: Words & { className?: string }) {
  const c = useTheme();
  const letters = useLetters();
  const { x, y, width, height, deep } = words;
  return <Art at={[x - width / 2 - 60, y - height - 60, width + 120, height + deep + 130]} paint={paintCast} by={{ ...words, c, letters }} className={className} style={{ transformOrigin: "50% 80%" }} />;
}
