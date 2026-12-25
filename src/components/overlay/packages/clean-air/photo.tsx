"use client";

import { Painted } from "./canvas";
import { fall, outline, rim, shadow, veil, type Ctx, type End, type Shape } from "./paint";
import css from "./photo.module.css";

/** Around a photo: what it throws on what is behind it, and the light along its edge. */
function paintFrame(ctx: Ctx, { shape, over }: { shape: Shape; over: boolean }) {
  const path = new Path2D(outline(shape));
  if (!over) return shadow(ctx, path, 0.55, 2);
  ctx.clip(path);
  ctx.fillStyle = fall(ctx, shape.y, shape.h, [[0, veil("#ffffff", 0.16)], [0.2, veil("#ffffff", 0)], [0.6, veil("#030818", 0)], [1, veil("#030818", 0.75)]]);
  ctx.fill(path);
  rim(ctx, path, shape, { rim: [0.95, 0.6, 0.4, 0.3] });
}

/** Where an end of a frame is in the middle, and how far it reaches out from there. */
const endOf = (e: End) => ("x" in e ? [e.x, 0] : [e.mid, e.lean / 2]) as [number, number];

/**
 * A photo cut by the S. They are squares, and what is to be seen is in the
 * circle in their middle: that comes to stand in the middle of the frame.
 * `out`: of somebody who is out, in the shade.
 */
export function Photo({ src, onError, shape, ground, out = false }: { src: string; onError: () => void; shape: Shape; ground: string; out?: boolean }) {
  const [[x0, out0], [x1, out1]] = [endOf(shape.left), endOf(shape.right)];
  const size = Math.max(shape.h, x1 - x0 + 2 * Math.max(out0, out1));
  const edge = (over: boolean) => <Painted x={x0 - 60} y={shape.y} width={x1 - x0 + 120} height={shape.h} pad={40} paint={paintFrame} from={{ shape, over }} />;
  return (
    <>
      {edge(false)}
      <span className={css.cut} style={{ clipPath: `path("${outline(shape)}")` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" onError={onError} className={css.photo} data-out={out ? "" : undefined} style={{ left: (x0 + x1 - size) / 2, top: shape.y - (size - shape.h) * 0.3, width: size, height: size, background: ground }} />
      </span>
      {edge(true)}
    </>
  );
}
