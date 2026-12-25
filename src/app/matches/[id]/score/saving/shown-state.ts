/** What the scoring screen shows, as the server sends it and as it is compared. */

import { type PredictionBase } from "~/lib/scoring-prediction";
import { deliveryLabel } from "~/lib/cricket";
import type { Match, TeamPlayer } from "~/lib/match-types";
import type { DeliveryToEdit } from "../components/EditBallDialog";

/** A screen state and the stored documents behind it. */
export type ShownState = { snapshot: Snapshot; base: PredictionBase | null };

/** What `getScoringState` returns. */
export type Snapshot = {
  match: Match;
  strikerId: string | null;
  nonStrikerId: string | null;
  bowlerId: string | null;
  lastOverBowlerId: string | null;
  thisOverDeliveries: DeliveryToEdit[];
};

export type Player = TeamPlayer;

/** What the screen shows of a snapshot, to compare a prediction with the server. */
export function shownFigures(s: Snapshot) {
  const m = s.match;
  const inn = m.innings?.find((i) => i.innings_number === m.current_innings);
  const bat = (id: string | null) => {
    const p = inn?.batting_performances?.find((b) => b.user_id === id);
    return p ? [id, p.runs_scored, p.balls_faced, p.fours, p.sixes] : [id];
  };
  const bowl = inn?.bowling_performances?.find(
    (b) => b.user_id === s.bowlerId,
  );
  return JSON.stringify([
    m.current_innings,
    inn?.total_runs,
    inn?.total_wickets,
    inn?.total_balls,
    bat(s.strikerId),
    bat(s.nonStrikerId),
    inn?.lone_batter_id ?? null,
    s.bowlerId,
    bowl
      ? [bowl.overs_bowled, bowl.maidens, bowl.runs_conceded, bowl.wickets_taken]
      : null,
    s.lastOverBowlerId,
    s.thisOverDeliveries.map(deliveryLabel),
  ]);
}

/** What the screen waits for after showing what is queued (`foldPending`). */
export function awaitingOf(folded: {
  waiting: boolean;
  endsInnings: boolean;
}): "action" | "innings_end" | null {
  if (!folded.waiting) return null;
  return folded.endsInnings ? "innings_end" : "action";
}
