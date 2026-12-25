"use client";

/**
 * While a scorer corrects the score: "black" covers the picture, "clean"
 * shows no graphics, "card" says so where the score bar was.
 */

import type { HoldMode } from "~/lib/overlay-state";
import { cn } from "~/lib/utils";
import { OV } from "./overlay-kit";
import { SAFE, SAFE_WIDTH } from "./packages/shared/layout";

export function HoldScreen({
  mode,
  message = "Score being updated",
}: {
  mode: HoldMode | null;
  message?: string;
}) {
  if (!mode || mode === "clean") return null;
  if (mode === "black") {
    return <div aria-label="Holding" className="fixed inset-0 z-60 bg-black" />;
  }
  return (
    <div
      className={cn(
        "fixed z-60 flex items-center rounded-lg px-10 text-[2.75rem] font-semibold leading-none",
        OV.bar,
      )}
      style={{
        left: SAFE.x,
        bottom: SAFE.y,
        width: SAFE_WIDTH,
        height: 112,
        fontFamily: "var(--pkg-font-display)",
      }}
    >
      {message}
    </div>
  );
}
