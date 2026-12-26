"use client";

/**
 * Somebody's photo in the window of a stage: an arched steel frame, the
 * picture melting into the lacquer at its foot. A photo is a square of which
 * its owner chose the middle circle, so all of its width is to be seen.
 */
import { useImageFallback } from "../shared/use-image-fallback";
import { Art, archPath, arched, box, clear, fill, gradient, line, metal, relief, SEAM, SHADE, shadow, within, type Pen } from "./paint";
import { useTheme, type Theme } from "./theme";

interface Frame {
  width: number;
  height: number;
}

const shapeOf = ({ width, height }: Frame) => [0, 0, width, height, { sag: width * 0.06, left: width * 0.06 }] as const;

function paintFrame(g: Pen, { c, ...frame }: Frame & { c: Theme }): void {
  const { width, height } = frame;
  const edge = arched(...shapeOf(frame));
  shadow(g, edge(-1), clear(SHADE, 0.65), 12, 10);
  fill(g, edge(-1), c.ink, 0.85);
  fill(g, edge(0), metal(g, 0, height));
  fill(g, edge(4), SEAM);
  fill(g, edge(5), gradient(g, 0, 0, 0, height, `${c.lacquer1} 0%, ${c.lacquer2} 60%, ${c.lacquer3} 100%`));
  within(g, edge(5), () => relief(g, [0, 0, width, height], { at: [width / 2, height * 0.4], radius: height, petals: 34, alpha: 0.16, lit: c.fold1, shade: c.fold2 }));
}

/** The glass before it. */
function paintGlass(g: Pen, { c, ...frame }: Frame & { c: Theme }): void {
  const { width, height } = frame;
  const edge = arched(...shapeOf(frame));
  within(g, edge(5), () => {
    // The photo ends before the frame does: by then nothing of it is to be seen.
    fill(g, box(0, 0, width, height), gradient(g, 0, width * 0.66, 0, width * 1.03, `${clear(c.lacquer3, 0)} 0%, ${clear(c.lacquer3, 0.36)} 45%, ${clear(c.lacquer3, 0.82)} 76%, ${c.lacquer3} 100%`));
    fill(g, box(0, 0, width, height * 0.4), gradient(g, 0, 0, 0, height * 0.4, "#ffffff57 0%, #ffffff00 100%"), 0.35);
  });
  line(g, edge(6), "#ffffff", 1.6, 0.4);
}

/** Null where there is no photo, or it does not load: then whoever asks shows something else. */
export function useWindow(photo: string | null | undefined) {
  const img = useImageFallback(photo);
  return img.show && photo ? { photo, onError: img.onError } : null;
}

export function Window({ x, y, photo, onError, className, ...frame }: Frame & { x: number; y: number; className?: string } & NonNullable<ReturnType<typeof useWindow>>) {
  const c = useTheme();
  const { width, height } = frame;
  const side = width * 1.02;
  return (
    <span className={className} style={{ position: "absolute", left: x, top: y, width, height }}>
      <Art at={[-30, -30, width + 60, height + 70]} paint={paintFrame} by={{ ...frame, c }} />
      <span style={{ position: "absolute", inset: 0, clipPath: `path("${archPath(...shapeOf(frame))(5)}")` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt="" onError={onError} style={{ position: "absolute", left: (width - side) / 2, top: width * 0.02, width: side, height: side, maxWidth: "none", objectFit: "cover" }} />
      </span>
      <Art at={[0, 0, width, height]} paint={paintGlass} by={{ ...frame, c }} />
    </span>
  );
}
