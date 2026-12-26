"use client";

import type { Match } from "~/lib/match-types";
import { OverlayStage } from "./overlay-stage";
import { ScaledFrame } from "./scaled-frame";
import type { LiveMatchState } from "./types";
import type { OverlayLayers } from "./use-overlay-state";

interface OverlayPreviewProps {
  state: LiveMatchState | null;
  match: Match | null;
  /** What is on air (`useOverlayLayers`, as on the OBS output). */
  layers: OverlayLayers;
  /** Accessible name, e.g. "Overlay preview: what is on air". */
  label: string;
  className?: string;
}

/**
 * What the stream shows, small: drawn by the stream's own parts, so that it
 * is what is on air and not what was tapped. The camera's picture is not
 * known here: a checkerboard stands for it.
 */
export function OverlayPreview({
  state,
  match,
  layers,
  label,
  className,
}: OverlayPreviewProps) {
  return (
    <ScaledFrame label={label} className={className}>
      <OverlayStage state={state} match={match} layers={layers} preview />
    </ScaledFrame>
  );
}
