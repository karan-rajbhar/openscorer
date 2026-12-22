"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  centrePhoto,
  dragPhoto,
  MAX_ZOOM,
  minZoomOf,
  movePhoto,
  SHARP_PX,
  zoomOf,
  zoomPhoto,
  type Crop,
  type Picture,
  type Point,
} from "~/lib/photo-crop";
import { cn } from "~/lib/utils";

export interface CropImage extends Picture {
  url: string;
  /** Saved on white (a JPEG): its empty edge is white, not see-through. */
  onWhite?: boolean;
}

/** A finger that moved less than this tapped the photo. */
const TAP_PX = 6;
/** One press of an arrow key, as a share of the frame. */
const KEY_STEP = 0.05;

const ARROWS: Record<string, { by: Point; said: string }> = {
  ArrowLeft: { by: { x: -KEY_STEP, y: 0 }, said: "Moved left" },
  ArrowRight: { by: { x: KEY_STEP, y: 0 }, said: "Moved right" },
  ArrowUp: { by: { x: 0, y: -KEY_STEP }, said: "Moved up" },
  ArrowDown: { by: { x: 0, y: KEY_STEP }, said: "Moved down" },
};

/** Whose photo it is: people meet a player's and a team's in other places. */
export type PhotoOf = "player" | "team";

/** The chosen square of the picture, filling the square box it is in. */
function CroppedImage({ image, crop }: { image: CropImage; crop: Crop }) {
  const share = (px: number) => `${(px / crop.size) * 100}%`;
  return (
    <>
      {image.onWhite && (
        <span aria-hidden="true" className="absolute inset-0 bg-white" />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute max-w-none select-none"
        style={{
          width: share(image.width),
          height: share(image.height),
          left: share(-crop.x),
          top: share(-crop.y),
        }}
      />
    </>
  );
}

function Preview({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <figure className="flex flex-col items-center gap-1.5">
      <span className={cn("relative block overflow-hidden", className)}>
        {children}
      </span>
      <figcaption className="text-center text-xs text-muted-foreground">
        {label}
      </figcaption>
    </figure>
  );
}

/**
 * The photo as people will meet it. A player's: round, as `Avatar` cuts it,
 * and in the 4:5 frame of the auction's sold graphic, the narrowest an
 * auction uses (both `object-cover` the square, so the frame loses a little
 * of its sides). A team's: round on its page, in lists and on the score
 * graphics, small as beside a score, and the whole square on an auction's
 * big screen, whose panels are dark.
 */
export function PhotoPreviews({
  image,
  crop,
  of = "player",
}: {
  image: CropImage;
  crop: Crop;
  of?: PhotoOf;
}) {
  const picture = <CroppedImage image={image} crop={crop} />;
  if (of === "team") {
    return (
      <div className="flex items-end justify-center gap-6">
        <Preview
          label="Team page"
          className="h-20 w-20 rounded-full ring-4 ring-muted"
        >
          {picture}
        </Preview>
        <Preview
          label="Lists, scores"
          className="h-10 w-10 rounded-full ring-1 ring-border"
        >
          {picture}
        </Preview>
        <Preview
          label="Auction screen"
          className="h-20 w-20 rounded-md bg-slate-900"
        >
          {picture}
        </Preview>
      </div>
    );
  }
  return (
    <div className="flex items-end justify-center gap-8">
      <Preview
        label="Profile and lists"
        className="h-20 w-20 rounded-full ring-4 ring-muted"
      >
        {picture}
      </Preview>
      <Preview label="Auction screen" className="h-[6.25rem] w-20 rounded-lg">
        <span className="absolute left-1/2 top-0 block aspect-square h-full -translate-x-1/2">
          {picture}
        </span>
      </Preview>
    </div>
  );
}

/** Dragging, pinching, tapping and the wheel on the frame. */
function useGestures(
  image: CropImage,
  crop: Crop,
  onChange: (crop: Crop) => void,
) {
  const frame = useRef<HTMLButtonElement>(null);
  const fingers = useRef(new Map<number, Point>());
  /** Where the fingers and the square were when the last one came or went. */
  const start = useRef<{ from: Point[]; crop: Crop } | null>(null);
  const tapped = useRef(false);
  const [dragging, setDragging] = useState(false);
  const latest = useRef({ image, crop, onChange });
  useEffect(() => {
    latest.current = { image, crop, onChange };
  });

  const pointOf = (e: { clientX: number; clientY: number }): Point => {
    const box = frame.current!.getBoundingClientRect();
    return {
      x: (e.clientX - box.left) / (box.width || 1),
      y: (e.clientY - box.top) / (box.height || 1),
    };
  };
  const down = () => [...fingers.current.values()].slice(0, 2);
  const restart = () => {
    start.current = fingers.current.size ? { from: down(), crop } : null;
  };

  // React's own wheel listener cannot stop the page scrolling.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { image, crop, onChange } = latest.current;
      const box = el.getBoundingClientRect();
      // A trackpad's pinch comes as a wheel with ctrlKey, in small steps.
      const by = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      onChange(
        zoomPhoto(image, crop, zoomOf(image, crop) * by, {
          x: (e.clientX - box.left) / (box.width || 1),
          y: (e.clientY - box.top) / (box.height || 1),
        }),
      );
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const lift = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    if (!fingers.current.size) setDragging(false);
    restart();
  };

  return {
    dragging,
    handlers: {
      ref: frame,
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        frame.current?.setPointerCapture?.(e.pointerId);
        tapped.current = fingers.current.size === 0;
        fingers.current.set(e.pointerId, pointOf(e));
        setDragging(true);
        restart();
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!fingers.current.has(e.pointerId) || !start.current) return;
        fingers.current.set(e.pointerId, pointOf(e));
        const { from, crop: begun } = start.current;
        const to = down();
        const width = frame.current?.getBoundingClientRect().width ?? 0;
        const far = to.some(
          (p, i) =>
            Math.hypot(p.x - from[i]!.x, p.y - from[i]!.y) * width > TAP_PX,
        );
        if (tapped.current && !far) return;
        tapped.current = false;
        onChange(dragPhoto(image, begun, from, to));
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (tapped.current && fingers.current.has(e.pointerId)) {
          onChange(centrePhoto(image, crop, pointOf(e)));
        }
        tapped.current = false;
        lift(e);
      },
      onPointerCancel: lift,
      onLostPointerCapture: lift,
    },
  };
}

/**
 * Positions a photo: the picture moves and zooms under a fixed circle, and
 * the previews under it show what is kept. Drag, pinch or the wheel; a tap
 * on a face centres it (nobody has to drag); the slider, and the arrow, plus
 * and minus keys do the same.
 */
export function PhotoCropper({
  image,
  crop,
  onChange,
  of,
  className,
}: {
  image: CropImage;
  crop: Crop;
  onChange: (crop: Crop) => void;
  /** Whose photo it is, for the previews. */
  of?: PhotoOf;
  className?: string;
}) {
  const id = useId();
  const [said, setSaid] = useState("");
  const { dragging, handlers } = useGestures(image, crop, onChange);
  const zoom = zoomOf(image, crop);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const arrow = ARROWS[e.key];
    if (arrow) {
      onChange(movePhoto(image, crop, arrow.by));
      setSaid(arrow.said);
    } else if (e.key === "+" || e.key === "=") {
      onChange(zoomPhoto(image, crop, zoom * 1.1));
      setSaid("Zoomed in");
    } else if (e.key === "-") {
      onChange(zoomPhoto(image, crop, zoom / 1.1));
      setSaid("Zoomed out");
    } else {
      return;
    }
    e.preventDefault();
  };

  return (
    <div className={cn("space-y-4", className)}>
      <div>
        <button
          type="button"
          {...handlers}
          aria-label="Photo position. Arrow keys move the photo, plus and minus zoom."
          aria-describedby={`${id}-how`}
          onKeyDown={onKeyDown}
          className={cn(
            "relative mx-auto block aspect-square w-[min(100%,20rem,38dvh)] touch-none select-none overflow-hidden rounded-xl bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
            dragging ? "cursor-grabbing" : "cursor-grab",
          )}
        >
          <CroppedImage image={image} crop={crop} />
          {/* The circle: what is outside it is dimmed, not gone, as an
              auction shows some of it. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)] ring-2 ring-inset ring-white"
          />
        </button>
        <p
          id={`${id}-how`}
          className="mt-2 text-center text-xs text-muted-foreground"
        >
          Drag to move, pinch to zoom, tap to centre.
        </p>
        <p role="status" className="sr-only">
          {said}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <label
          htmlFor={`${id}-zoom`}
          className="text-xs font-semibold text-foreground"
        >
          Zoom
        </label>
        <input
          id={`${id}-zoom`}
          type="range"
          min={minZoomOf(image)}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          aria-valuetext={`${zoom.toFixed(1)} times`}
          onChange={(e) =>
            onChange(zoomPhoto(image, crop, Number(e.target.value)))
          }
          className="h-11 w-full min-w-0 cursor-pointer accent-primary"
        />
      </div>
      {crop.size < SHARP_PX && (
        <p role="status" className="text-center text-xs text-muted-foreground">
          This will look blurred on a large screen. Zoom out or choose a
          bigger photo.
        </p>
      )}
      <PhotoPreviews image={image} crop={crop} of={of} />
    </div>
  );
}
