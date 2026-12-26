"use client";

/**
 * Everything a match's stream draws on its transparent 1920x1080 canvas,
 * in the look the producer picked. Three places, and one graphic in each:
 *
 * - the whole picture: a full card (scorecard, table, teams, chart ...);
 *   everything else makes way for it;
 * - the score bar, and the sponsor in the corner;
 * - the lower third, clear of the bar.
 *
 * An event card (six, wicket ...) has the picture to itself but for the bar:
 * what else is there makes way until it is over. A four is only a band over
 * the bar, and the sponsor's corner stays.
 *
 * A running text has the picture's lower edge, and what stands there is
 * lifted over it. What is on air at any moment is decided before it gets here
 * (`use-overlay-state.ts`).
 * Nothing here is a control: what is drawn goes on air.
 *
 * Rendered by the page OBS shows and, scaled down, by the control room's
 * preview (positions are `fixed`; inside the preview's transformed canvas
 * that means the canvas, not the window).
 */

import type { ReactNode } from "react";
import type { Match } from "~/lib/match-types";
import {
  cardGraphic,
  strapGraphic,
  strapHidesScoreBug,
  viewGraphic,
} from "./graphics";
import { HoldScreen } from "./hold-screen";
import { useScorecardInnings } from "./overlay-data";
import { OnAir, OverlayElement } from "./packages/element";
import { OverlayPackageScope } from "./packages/registry";
import { overlayPhaseOf } from "./packages/shared/facts";
import { TICKER } from "./packages/shared/layout";
import type { ElementBaseProps, StingKind } from "./packages/types";
import { stingKindOf } from "./stings";
import type { LiveMatchState } from "./types";
import { useHeldState } from "./use-held-state";
import type { OverlayLayers } from "./use-overlay-state";
import { useSponsorTurn } from "./use-sponsor-turn";

export interface OverlayStageProps {
  /** Latest score; null while there is none to show. */
  state: LiveMatchState | null;
  match: Match | null;
  layers: OverlayLayers;
  /** The link names no match: a small note instead of a blank source. */
  notFound?: boolean;
  /** 1920x1080 action / title safe guides (setting up only). */
  showSafeZone?: boolean;
  /** A preview (control room, setup): honours prefers-reduced-motion. */
  preview?: boolean;
}

/** The event cards that leave the upper half of the picture free, in every look. */
const BANDS: ReadonlySet<StingKind> = new Set(["four", "free_hit"]);

/** What stands at the foot of the picture, lifted. A transformed box is where its fixed parts are placed. */
function Lifted({ by, children }: { by: number; children: ReactNode }) {
  return (
    <div
      className="fixed inset-0 transition-transform duration-500 ease-out motion-reduce:transition-none"
      style={{ transform: `translateY(-${by}px)` }}
    >
      {children}
    </div>
  );
}

export function OverlayStage({
  state: liveState,
  match,
  layers,
  notFound = false,
  showSafeZone = false,
  preview = false,
}: OverlayStageProps) {
  const { scene } = layers;
  const hold = layers.hold ?? null;
  // While the score is corrected, graphics keep the score they had.
  const state = useHeldState(liveState, hold !== null);
  const { innings } = useScorecardInnings(match);
  const sponsor = useSponsorTurn(scene.sponsors, scene.sponsorIndex);

  if (!state) {
    return (
      <div className="pointer-events-none fixed inset-0 select-none bg-transparent font-sans">
        {notFound && (
          <p className="absolute bottom-14 left-24 rounded-md bg-black/80 px-6 py-3 text-3xl text-white">
            This overlay link does not match an OpenScorer match. Copy it again
            from the match page.
          </p>
        )}
      </div>
    );
  }

  const phase = overlayPhaseOf(state);
  const base: ElementBaseProps = {
    state,
    match,
    snapshots: layers.snapshots ?? null,
    layout: scene.layout,
    sponsor,
  };
  // "Black" and "clean" show nothing but themselves, a holding card nothing beside it.
  const held = hold !== null;
  const sting = held ? null : layers.sting;
  const kind = sting && stingKindOf(sting);
  const picked = held || sting
    ? null
    : (cardGraphic(layers.card, base, innings) ??
      viewGraphic(layers.view, base, innings, scene.sponsors));
  const full = picked?.size === "full" ? picked : null;
  const third =
    full || held || sting
      ? null
      : (strapGraphic(layers.strap, base) ??
        (picked?.size === "third" ? picked : null));
  const inBarsPlace = !!third && strapHidesScoreBug(layers.strap);
  const barShown = scene.showBug && !held && !full && !inBarsPlace;

  const running =
    (!full && !held && scene.tickerVisible && scene.tickerText.trim()) || null;
  // The producer's own lift, and room for the text that runs under it all. A
  // bar at the top, and what stands in its place, has nothing under it.
  const top = scene.layout === "top";
  const lift = scene.marginOffsetPx + (running ? TICKER.lift : 0);

  return (
    <OverlayPackageScope
      theme={scene.theme}
      colours={scene.colours}
      state={state}
      respectReducedMotion={preview}
    >
      <div
        data-phase={phase}
        data-hold={hold ?? undefined}
        className="pointer-events-none fixed inset-0 select-none overflow-hidden bg-transparent"
      >
        <OnAir graphic={full} />

        <Lifted by={top ? 0 : lift}>
          <OverlayElement
            id="scoreBug"
            present={barShown}
            motionKey={`${state.total_runs}/${state.total_wickets}`}
            props={{ ...base, sponsorLine: scene.sponsor.trim() || null, phase }}
          />
        </Lifted>

        <Lifted by={top && inBarsPlace ? 0 : lift}>
          <OnAir graphic={third} motionKey={layers.strap?.id ?? null} />
        </Lifted>

        <OverlayElement
          id="sponsors"
          present={!!sponsor && !full && !held && (!kind || BANDS.has(kind))}
          motionKey={sponsor?.id}
          props={sponsor ? { ...base, sponsor } : undefined}
        />

        <Lifted by={scene.marginOffsetPx}>
          <OverlayElement
            id="ticker"
            present={!!running}
            motionKey={running}
            props={running ? { ...base, text: running } : undefined}
          />
        </Lifted>

        {/* One ball may bring two: the second comes in as the first did. */}
        <OnAir
          graphic={
            sting && kind
              ? { key: sting.id, element: "sting", size: "full", props: { ...base, sting, kind } }
              : null
          }
        />

        <HoldScreen mode={hold} layout={scene.layout} />

        {showSafeZone && (
          <div
            className="fixed inset-0 z-50"
            role="img"
            aria-label="Safe-zone guides: action safe 90 percent, title safe 80 percent"
          >
            <div className="absolute inset-[5%] border border-dashed border-amber-400/60 p-2 text-sm text-amber-300">
              Action safe (90%)
            </div>
            <div className="absolute inset-[10%] border border-dashed border-sky-400/60 p-2 text-sm text-sky-300">
              Title safe (80%)
            </div>
          </div>
        )}
      </div>
    </OverlayPackageScope>
  );
}
