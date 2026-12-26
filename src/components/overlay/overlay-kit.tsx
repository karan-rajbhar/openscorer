"use client";

/**
 * What the auction's big screen and the hold screen are drawn with: class
 * sets reading the `--ov-*` variables of the look on air
 * (`overlay-themes.ts`), and the frame that sets them. A match's graphics
 * have their own in each look (`packages/`).
 */

import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { useStageStyle } from "./packages/palette-context";

/** Class sets reading the look's variables (kept in a .tsx for Tailwind). */
export const OV = {
  bar: "bg-(--ov-bar) text-(--ov-bar-text)",
  barMuted: "text-(--ov-bar-muted)",
  panel: "bg-(--ov-panel) text-(--ov-panel-text)",
  panelMuted: "text-(--ov-panel-muted)",
  card: "bg-(--ov-card) text-(--ov-card-text)",
  cardMuted: "text-(--ov-card-muted)",
  cardLine: "border-(--ov-card-line)",
  accent: "bg-(--ov-accent) text-(--ov-accent-text)",
  accentText: "text-(--ov-accent)",
  line: "border-(--ov-line)",
  // Written so that Tailwind 3 took it for a colour: it never showed.
  shadow: "",
  team1: "bg-(--ov-team1) text-(--ov-team1-text)",
  team2: "bg-(--ov-team2) text-(--ov-team2-text)",
} as const;

/** The root of a graphic: the variables of the stage it stands on. */
export function OverlayFrame({
  className,
  style,
  children,
  ...rest
}: {
  className?: string;
  children: ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      style={{ ...useStageStyle(), ...style }}
      className={cn("select-none font-score", className)}
    >
      {children}
    </div>
  );
}
