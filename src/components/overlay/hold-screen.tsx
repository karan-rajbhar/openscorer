"use client";

/**
 * While a scorer corrects the score: "black" covers the picture, "clean"
 * shows no graphics, "card" says so in the score bar's place, in the look's
 * own hand.
 */

import { useContext } from "react";
import type { HoldMode } from "~/lib/overlay-state";
import { cn } from "~/lib/utils";
import { OV } from "./overlay-kit";
import { LookPartsContext } from "./packages/parts";
import { BAR, SAFE, SAFE_WIDTH } from "./packages/shared/layout";
import type { LayoutMode } from "./types";

const SAID = "Score being updated";

export function HoldScreen({ mode, layout }: { mode: HoldMode | null; layout: LayoutMode }) {
  const parts = useContext(LookPartsContext);
  if (!mode || mode === "clean") return null;
  if (mode === "black") {
    return <div aria-label="Holding" className="fixed inset-0 z-60 bg-black" />;
  }
  if (parts) return <parts.Line label="Holding" text={SAID} place="bar" layout={layout} />;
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
        height: BAR.height,
        fontFamily: "var(--pkg-font-display)",
      }}
    >
      {SAID}
    </div>
  );
}
