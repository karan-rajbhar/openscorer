"use client";

/**
 * Full-screen presentation cards: toss, playing XI, scorecard, partnership,
 * this over and the result. Each shows only what the match has: a card
 * whose data does not exist renders nothing, and
 * {@link presentationCardAvailable} lets the control room disable it.
 *
 * The visuals are the package's elements (`packages/`), falling back to
 * the Standard ones in `presentation-card-views.tsx`. No on-air buttons:
 * the producer hides a card from the control room (or Escape).
 */

import type { Match } from "~/lib/match-types";
import { playingXi, presentationCardAvailable } from "~/lib/overlay/desk";
import { useScorecardInnings } from "./overlay-data";
import type { OverlayThemeProps } from "./overlay-kit";
import { OverlayElement } from "./packages/element";
import { inningsTeamName } from "./scorecard-cards";
import type { LiveMatchState, PresentationCardType } from "./types";

export { playingXi, presentationCardAvailable };

interface PresentationCardsProps extends OverlayThemeProps {
  card: PresentationCardType;
  state: LiveMatchState;
  match: Match | null;
  /** Kept for callers; the cards have no on-air close button. */
  onClose?: () => void;
}

export function PresentationCards({
  card,
  state,
  match,
  theme = "standard",
  customColors = null,
}: PresentationCardsProps) {
  const { innings } = useScorecardInnings(match);
  const on = presentationCardAvailable(card, state, match);
  const base = {
    state,
    match,
    snapshots: null,
    theme,
    customColors,
    layout: "bottom" as const,
  };
  const current =
    innings.find((i) => i.innings_number === state.innings_number) ??
    innings[innings.length - 1];

  return (
    <>
      <OverlayElement
        id="toss"
        present={on && card === "toss"}
        props={base}
      />
      <OverlayElement
        id="playingXi"
        present={on && card === "playing_xi"}
        props={{ ...base, side: null }}
      />
      {current && (
        <OverlayElement
          id="scorecard"
          present={on && card === "scorecard"}
          props={{
            ...base,
            innings: current,
            teamName: inningsTeamName(state, current, match?.team1_id),
            full: true,
          }}
        />
      )}
      <OverlayElement
        id="partnership"
        present={on && card === "partnership"}
        props={{ ...base, variant: "card", strap: null }}
      />
      <OverlayElement
        id="thisOver"
        present={on && card === "over_summary"}
        props={{ ...base, variant: "card", strap: null }}
      />
      <OverlayElement
        id="result"
        present={on && card === "result"}
        props={{ ...base, innings }}
      />
    </>
  );
}
