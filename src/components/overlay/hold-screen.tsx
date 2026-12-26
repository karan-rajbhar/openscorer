"use client";

/**
 * While a scorer corrects the score: "black" covers the picture, "clean"
 * shows no graphics, "card" says so in the score bar's place, in the look's
 * own hand.
 */

import type { HoldMode } from "~/lib/overlay-state";
import { useParts } from "./packages/parts";
import type { LayoutMode } from "./types";

export function HoldScreen({ mode, layout }: { mode: HoldMode | null; layout: LayoutMode }) {
  if (mode === "black") return <div aria-label="Holding" className="fixed inset-0 z-60 bg-black" />;
  return mode === "card" ? <InTheBarsPlace layout={layout} /> : null;
}

function InTheBarsPlace({ layout }: { layout: LayoutMode }) {
  const { Line } = useParts();
  return <Line label="Holding" text="Score being updated" place="bar" layout={layout} />;
}
