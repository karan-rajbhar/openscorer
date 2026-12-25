"use client";

/**
 * The looks by id, and {@link OverlayPackageScope}: the root that puts one
 * on air (its palette, variables and fonts on the root; its components and
 * motion for every `OverlayElement` inside).
 *
 * Adding a look: build it in `packages/<id>/` as a `BroadcastPackage`, add
 * it to {@link OVERLAY_PACKAGES} and its name to `manifest.ts`.
 */

import { useMemo, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import {
  DEFAULT_OVERLAY_THEME,
  overlayThemeVars,
  resolveOverlayTheme,
  STANDARD_PALETTE,
  type OwnColours,
} from "../overlay-themes";
import type { LiveMatchState } from "../types";
import { OverlayStageContext } from "./element";
import { FRANCHISE_NIGHT } from "./franchise-night";
import { AUCTION_LOOK } from "./manifest";
import { MotionPreferenceContext } from "./motion";
import { StageStyleContext } from "./palette-context";
import { LookPartsContext } from "./parts";
import { SUMMER_BASH } from "./summer-bash";
import type { BroadcastPackage, PaletteContext } from "./types";
import { WORLD_EVENT_PACKAGE } from "./world-event";

/** Every look of a match's stream by id. */
export const OVERLAY_PACKAGES: Record<string, BroadcastPackage> = {
  [FRANCHISE_NIGHT.id]: FRANCHISE_NIGHT,
  [WORLD_EVENT_PACKAGE.id]: WORLD_EVENT_PACKAGE,
  [SUMMER_BASH.id]: SUMMER_BASH,
};

/** The colours and type of a look, without its elements. */
type LookStyle = Pick<BroadcastPackage, "id" | "palette" | "vars" | "fonts">;

/** The app's navy: an auction's big screen, which draws its own parts. */
const AUCTION_STANDARD: LookStyle = {
  id: AUCTION_LOOK.id,
  palette: () => STANDARD_PALETTE,
};

/** The look a theme id selects (former and unknown ids: the nearest one). */
export function resolveOverlayPackage(
  theme: string | null | undefined,
): BroadcastPackage {
  return (
    OVERLAY_PACKAGES[resolveOverlayTheme(theme)] ??
    OVERLAY_PACKAGES[DEFAULT_OVERLAY_THEME]!
  );
}

/** The root style a look gets for this match and scene. */
export function packageStyle(pkg: LookStyle, ctx: PaletteContext) {
  return {
    ...overlayThemeVars(pkg.palette(ctx)),
    ...(pkg.vars?.(ctx) ?? {}),
    ...(pkg.fonts?.display ? { "--pkg-font-display": pkg.fonts.display } : {}),
    ...(pkg.fonts?.text ? { "--pkg-font-text": pkg.fonts.text } : {}),
    ...(pkg.fonts?.figures ? { "--pkg-font-figures": pkg.fonts.figures } : {}),
  } as React.CSSProperties;
}

/**
 * Puts the look for `theme` on air for its children: the stage (OBS output
 * and previews), the gallery and an auction's big screen, the one place
 * where "standard" is still a look.
 */
export function OverlayPackageScope({
  theme,
  colours = null,
  state,
  respectReducedMotion = false,
  className,
  children,
}: {
  theme: string;
  /** The producer's own colours in place of the look's. */
  colours?: OwnColours | null;
  state: LiveMatchState | null;
  /** Previews: honour prefers-reduced-motion (the OBS output never does). */
  respectReducedMotion?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const pkg = theme === AUCTION_LOOK.id ? null : resolveOverlayPackage(theme);
  const look = pkg ?? AUCTION_STANDARD;
  const style = packageStyle(look, { state, colours });
  const styleKey = JSON.stringify(style);
  // Stable while the colours do not change (consumers re-render less).
  const stageStyle = useMemo(
    () => JSON.parse(styleKey) as React.CSSProperties,
    [styleKey],
  );
  const stage = useMemo(
    () => (pkg ? { elements: pkg.elements, motion: pkg.motion ?? {} } : null),
    [pkg],
  );
  const motionPref = useMemo(
    () => ({ respectReducedMotion }),
    [respectReducedMotion],
  );
  return (
    <StageStyleContext.Provider value={stageStyle}>
      <OverlayStageContext.Provider value={stage}>
        <MotionPreferenceContext.Provider value={motionPref}>
          <LookPartsContext.Provider value={pkg?.parts ?? null}>
            <div
              data-package={look.id}
              style={stageStyle}
              className={cn("contents", look.fonts?.className, className)}
            >
              {children}
            </div>
          </LookPartsContext.Provider>
        </MotionPreferenceContext.Provider>
      </OverlayStageContext.Provider>
    </StageStyleContext.Provider>
  );
}
