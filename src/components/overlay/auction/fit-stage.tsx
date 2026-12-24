"use client";

/**
 * The auction screen's 1920x1080 canvas, scaled to fit any window and
 * centred in it: a projector or a laptop shows the same picture as an OBS
 * source at 1920x1080 (scale 1). The canvas is a transformed box, so the
 * `fixed` graphics inside it are placed on the canvas, not the window.
 *
 * A match's overlay stands on it too where its link says `?fit=1`: a
 * streaming app on a phone gives a web page less than 1920x1080.
 *
 * `backdrop` paints the whole window behind it for a projector; overlay
 * pages are otherwise transparent (`TransparentPage`), as OBS needs.
 */

import { useLayoutEffect, useState, type ReactNode } from "react";
import { STAGE } from "./view-model";

/** The scale at which the canvas fits a window of this size. */
export function fitScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.min(width / STAGE.width, height / STAGE.height);
}

export function FitStage({
  backdrop = null,
  children,
}: {
  backdrop?: string | null;
  children: ReactNode;
}) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setScale(fitScale(window.innerWidth, window.innerHeight));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return (
    <div
      data-auction-screen=""
      className="pointer-events-none fixed inset-0 select-none overflow-hidden"
      style={{ background: backdrop ?? "transparent" }}
    >
      <div
        data-auction-canvas=""
        className="absolute left-1/2 top-1/2 overflow-hidden"
        style={{
          width: STAGE.width,
          height: STAGE.height,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
