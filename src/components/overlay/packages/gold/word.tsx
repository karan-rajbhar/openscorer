"use client";

/** The great words. The known ones are cast once and for all (docs/overlay-art/gold), a milestone's own title is set in letters. */

import { useState } from "react";
import { cn } from "~/lib/utils";
import { useImageFallback } from "../shared/use-image-fallback";
import css from "./gold.module.css";
import { At, Name } from "./letters";

/** Where a picture lies around the middle of its word's foot. */
const PICTURES = {
  six: ["six", -721, -507, 1478, 660],
  wicketLeft: ["wicket-left", -761, -362, 856, 476],
  wicketRight: ["wicket-right", -121, -357, 922, 467],
  hundred: ["hundred", -780, -265, 1555, 346],
  hat_trick: ["hat-trick", -765, -255, 1541, 332],
  five_for: ["five-for", -651, -532, 1322, 609],
  four: ["four", -475, -209, 955, 272],
  fifty: ["fifty", -467, -205, 952, 265],
  free_hit: ["free-hit", -494, -180, 996, 231],
  three_for: ["three-for", -330, -228, 665, 259],
  light: ["light", 132, 0, 1788, 902],
  comet: ["comet", 1005, 0, 848, 789],
} as const;
export type PictureName = keyof typeof PICTURES;

const srcOf = (of: PictureName) => `/overlay/gold/${PICTURES[of][0]}.webp`;

/** `x`, `y`: where the middle of the word's foot stands. One that does not load leaves nothing, no empty frame. */
export function Picture({ of, x = 0, y = 0, scale = 1, className, onError }: { of: PictureName; x?: number; y?: number; scale?: number; className?: string; onError?: () => void }) {
  const [, dx, dy, w, h] = PICTURES[of];
  const image = useImageFallback(srcOf(of));
  if (!image.show) return null;
  const lost = () => {
    image.onError();
    onError?.();
  };
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={srcOf(of)} alt="" onError={lost} className={cn(css.place, className)} style={{ left: x + dx * scale, top: y + dy * scale, width: w * scale, height: h * scale, maxWidth: "none" }} />;
}

/** A picture that did not come is asked for again after so long. */
const AGAIN_MS = 30_000;
const kept = new Map<PictureName, HTMLImageElement>();
/** Has them at hand before the first is wanted: a six does not wait for its letters. */
export function loadPictures() {
  for (const of of Object.keys(PICTURES) as PictureName[]) {
    if (kept.has(of)) continue;
    const image = new Image();
    image.onerror = () => setTimeout(() => (image.src = srcOf(of)), AGAIN_MS);
    image.src = srcOf(of);
    kept.set(of, image);
  }
}

/** Whether a word can be shown as it was cast: not while one of its pictures is still on its way, or did not come. */
export function useCast(names: readonly PictureName[]) {
  const [lost, setLost] = useState(() => names.map((of) => kept.get(of)).some((image) => image && !(image.complete && image.naturalWidth)));
  return { cast: names.length > 0 && !lost, onError: () => setLost(true) };
}

/** Words nobody can know before, as near to the cast ones as letters come. */
export const Title = ({ text, x, y, w, max }: { text: string; x: number; y: number; w: number; max: number }) => (
  <div className={css.title}>
    {[css.titleBody, css.titleFace].map((face, i) => (
      <At key={face} x={x} y={y} w={w} to="middle" className={face}>
        <span aria-hidden={i > 0} className={css.titleLine}>
          <Name forms={text} max={max} min={44} wide={100} />
        </span>
      </At>
    ))}
  </div>
);
