/**
 * What a stream can show besides the score, by hand or by itself: which
 * element draws it, whether it takes the whole picture, and whether there is
 * anything to show. Nothing is made up: what has no data is not offered.
 *
 * Pure: the stage, the control room and the phone's remote read it.
 */

import { playingXi, presentationCardAvailable } from "~/lib/overlay/card-data";
import type { Innings, Match } from "~/lib/match-types";
import { winPredictorFromLive } from "~/lib/win-predictor";
import {
  ballsPerOverOf,
  chartAvailable,
  inningsBreakOf,
  inningsTeamName,
  overlayPhaseOf,
  playerInSlot,
  strapText,
  wagonWheelAvailable,
  winPredictorAvailable,
  type PlayerSlot,
} from "./packages/shared/facts";
import type {
  BreakKind,
  ElementBaseProps,
  OverlayElementId,
  OverlayElementProps,
} from "./packages/types";
import type {
  ActiveLowerThirdStrap,
  BroadcastViewId,
  LiveMatchState,
  LowerThirdStrapType,
  OverlaySnapshots,
  PresentationCardType,
  SponsorItem,
} from "./types";

/** Over the whole picture (the score bar makes way), or a strip above the bar. */
export type GraphicSize = "full" | "third";

/** One thing on air: the element that draws it, and its props. */
export type Graphic = {
  [E in OverlayElementId]: {
    /** Another key is another graphic: this one goes before that one comes. */
    key: string;
    element: E;
    size: GraphicSize;
    props: OverlayElementProps[E];
  };
}[OverlayElementId];

/** What the producer picks by number. The numbers are kept: saved commands name them. */
export const VIEWS: ReadonlyArray<{
  id: BroadcastViewId;
  label: string;
  size: GraphicSize;
}> = [
  { id: "2", label: "Batting card, 1st innings", size: "full" },
  { id: "3", label: "Bowling card, 1st innings", size: "full" },
  { id: "4", label: "Batting card, 2nd innings", size: "full" },
  { id: "5", label: "Bowling card, 2nd innings", size: "full" },
  { id: "45", label: "Fall of wickets", size: "full" },
  { id: "6", label: "Playing XI, team 1", size: "full" },
  { id: "7", label: "Playing XI, team 2", size: "full" },
  { id: "13", label: "Match intro", size: "full" },
  { id: "14", label: "Innings break", size: "full" },
  { id: "15", label: "Drinks break", size: "third" },
  { id: "28", label: "Rain delay", size: "third" },
  { id: "16", label: "Striker figures", size: "third" },
  { id: "17", label: "Non-striker figures", size: "third" },
  { id: "18", label: "Bowler figures", size: "third" },
  { id: "19", label: "Last out figures", size: "third" },
  { id: "24", label: "Striker career", size: "third" },
  { id: "25", label: "Non-striker career", size: "third" },
  { id: "26", label: "Bowler career", size: "third" },
  { id: "27", label: "Last out career", size: "third" },
  { id: "36", label: "Striker this tournament", size: "third" },
  { id: "37", label: "Non-striker this tournament", size: "third" },
  { id: "38", label: "Bowler this tournament", size: "third" },
  { id: "39", label: "Last out this tournament", size: "third" },
  { id: "23", label: "Partnership split", size: "full" },
  { id: "40", label: "Wagon wheel", size: "full" },
  { id: "8", label: "Match summary", size: "full" },
  { id: "21", label: "Runs per over", size: "full" },
  { id: "22", label: "Worm", size: "full" },
  { id: "41", label: "Run rates", size: "full" },
  { id: "48", label: "Both sides at this stage", size: "full" },
  { id: "42", label: "Win predictor card", size: "full" },
  { id: "20", label: "Points table", size: "full" },
  { id: "43", label: "Leaderboard", size: "full" },
  { id: "47", label: "Most wickets", size: "full" },
  { id: "44", label: "Next match", size: "full" },
  { id: "29", label: "Player of the match", size: "full" },
  { id: "46", label: "Our sponsors", size: "full" },
];

const VIEW = new Map(VIEWS.map((v) => [v.id, v]));

/** Whose figures a view shows. */
const SLOT: Partial<Record<BroadcastViewId, PlayerSlot>> = {
  "16": "striker",
  "17": "non_striker",
  "18": "bowler",
  "19": "last_out",
  "24": "striker",
  "25": "non_striker",
  "26": "bowler",
  "27": "last_out",
  "36": "striker",
  "37": "non_striker",
  "38": "bowler",
  "39": "last_out",
};

/** The match as a graphic needs it. */
export interface GraphicData {
  state: LiveMatchState;
  match?: Match | null;
  snapshots?: OverlaySnapshots | null;
  /** The stream's sponsors (`scene.sponsors`). */
  sponsors?: readonly SponsorItem[];
}

/** At the break the innings just over: nobody is out in the next one yet. */
const justOver = (state: LiveMatchState, innings: Innings[] = []) =>
  overlayPhaseOf(state) === "break" ? inningsBreakOf(state, innings)?.innings : undefined;

/** Whether a view has the data it shows. */
export function viewAvailable(
  view: BroadcastViewId,
  { state, match, snapshots, sponsors }: GraphicData,
): boolean {
  const innings = state.innings_number ?? 0;
  const slot = SLOT[view];
  switch (view) {
    case "15":
    case "28":
      return true;
    case "2":
    case "3":
    case "8":
      return innings >= 1;
    case "4":
    case "5":
      return innings >= 2;
    case "45":
      return (justOver(state, match?.innings)?.total_wickets ?? state.total_wickets ?? 0) > 0;
    case "6":
      return playingXi(match?.team1?.team_players).length > 0;
    case "7":
      return playingXi(match?.team2?.team_players).length > 0;
    case "13":
      return !!state.team1_name && !!state.team2_name;
    case "14":
      return innings >= 2 || !!state.innings_completed;
    case "16":
    case "17":
    case "18":
    case "19":
      return !!playerInSlot(state, slot!).name;
    case "24":
    case "25":
    case "26":
    case "27":
      return !!playerInSlot(state, slot!).id;
    case "36":
    case "37":
    case "38":
    case "39": {
      const id = playerInSlot(state, slot!).id;
      return !!id && !!snapshots?.series?.[id];
    }
    case "20":
      return !!snapshots?.pointsTable?.rows.length;
    case "21":
      return chartAvailable("manhattan", state);
    case "22":
      return chartAvailable("worm", state);
    case "41":
      return chartAvailable("run_rate", state);
    case "48":
      // The side batting second has faced a ball: as many of the first are set beside it.
      return innings > 2 || (innings === 2 && (state.total_balls ?? 0) > 0);
    case "23":
      return presentationCardAvailable("partnership", state, match);
    case "29":
      return !!match?.player_of_the_match?.full_name;
    case "40":
      return wagonWheelAvailable(state);
    case "42":
      return winPredictorAvailable(state);
    case "43":
      return !!snapshots?.leaderboard?.rows.length;
    case "47":
      return !!snapshots?.mostWickets?.rows.length;
    case "44":
      return !!snapshots?.nextFixture;
    case "46":
      return !!sponsors?.length;
    default:
      return false;
  }
}

/** An element with its props, checked together. */
function graphic<E extends OverlayElementId>(
  key: string,
  element: E,
  size: GraphicSize,
  props: OverlayElementProps[E],
): Graphic {
  return { key, element, size, props } as Graphic;
}

/** One innings with the names of who bats and who bowls in it. */
function inningsWithSides(
  { state, match }: ElementBaseProps,
  innings: readonly Innings[],
  n: number,
) {
  const inn = innings.find((i) => i.innings_number === n);
  if (!inn) return null;
  const batting = inningsTeamName(state, inn, match?.team1_id);
  const bowling =
    (batting === state.team1_name ? state.team2_name : state.team1_name) ?? "";
  return { inn, batting, bowling };
}

/** What a view puts on air; null: nothing to show. */
export function viewGraphic(
  view: BroadcastViewId | null | undefined,
  base: ElementBaseProps,
  innings: Innings[],
  sponsors: SponsorItem[] = [],
): Graphic | null {
  const known = view ? VIEW.get(view) : undefined;
  if (!known) return null;
  const { state, match, snapshots } = base;
  if (!viewAvailable(known.id, { state, match, snapshots, sponsors })) return null;
  const slot = SLOT[known.id];
  // One view has two elements: a projected score before the chase, chances in it.
  const put = <E extends OverlayElementId>(element: E, props: OverlayElementProps[E]) =>
    graphic(`view-${known.id}-${element}`, element, known.size, props);
  const of = (n: number) => inningsWithSides(base, innings, n);
  switch (known.id) {
    case "2":
    case "4": {
      const s = of(known.id === "2" ? 1 : 2);
      return s && put("scorecard", { ...base, innings: s.inn, teamName: s.batting, full: false });
    }
    case "3":
    case "5": {
      const s = of(known.id === "3" ? 1 : 2);
      return s && put("bowlingCard", { ...base, innings: s.inn, teamName: s.bowling });
    }
    case "45": {
      const s = of(justOver(state, innings)?.innings_number ?? state.innings_number ?? 1);
      return s && put("fallOfWickets", { ...base, innings: s.inn, teamName: s.batting });
    }
    case "6":
      return put("playingXi", { ...base, side: 1 });
    case "7":
      return put("playingXi", { ...base, side: 2 });
    case "8":
      return put("matchSummary", { ...base, innings });
    case "13":
      return put("matchIntro", base);
    case "14":
      return put("inningsBreak", { ...base, innings });
    case "15":
      return put("breakStrap", { ...base, kind: "drinks", variant: "card", strap: null });
    case "28":
      return put("breakStrap", { ...base, kind: "rain_delay", variant: "card", strap: null });
    case "18":
      return put("bowlerLowerThird", { ...base, variant: "figures", strap: null });
    case "16":
    case "17":
    case "19":
      return put("batterLowerThird", {
        ...base,
        slot: slot as Exclude<PlayerSlot, "bowler">,
        variant: "figures",
        strap: null,
      });
    case "24":
    case "25":
    case "26":
    case "27":
      return put("playerProfile", { ...base, slot: slot!, mode: "career" });
    case "36":
    case "37":
    case "38":
    case "39":
      return put("playerProfile", { ...base, slot: slot!, mode: "tournament" });
    case "20":
      return put("pointsTable", { ...base, table: snapshots!.pointsTable! });
    case "43":
      return put("leaderboard", { ...base, board: snapshots!.leaderboard! });
    case "47":
      return put("leaderboard", { ...base, board: snapshots!.mostWickets! });
    case "44":
      return put("nextFixture", { ...base, fixture: snapshots!.nextFixture! });
    case "21":
      return put("runsPerOver", base);
    case "22":
      return put("worm", base);
    case "41":
      return put("runRates", base);
    case "48":
      return put("comparison", base);
    case "23":
      return put("partnership", { ...base, variant: "split", strap: null });
    case "29":
      return put("playerOfTheMatch", { ...base, innings });
    case "40":
      return put("wagonWheel", { ...base, batterId: state.striker_id ?? null });
    case "42":
      return winPredictorFromLive(state)?.kind === "projection"
        ? put("projectedScore", { ...base, variant: "card", strap: null })
        : put("winPredictor", { ...base, variant: "card", strap: null });
    case "46":
      return put("sponsorWall", { ...base, sponsors });
    default:
      return null;
  }
}

/** What a presentation card puts on air; null: nothing to show. */
export function cardGraphic(
  card: PresentationCardType,
  base: ElementBaseProps,
  innings: Innings[],
): Graphic | null {
  const { state, match } = base;
  if (!presentationCardAvailable(card, state, match)) return null;
  const put = <E extends OverlayElementId>(element: E, props: OverlayElementProps[E]) =>
    graphic(`card-${card}`, element, "full", props);
  switch (card) {
    case "toss":
      return put("toss", base);
    case "playing_xi":
      return put("playingXi", { ...base, side: null });
    case "scorecard": {
      const current =
        innings.find((i) => i.innings_number === state.innings_number) ??
        innings[innings.length - 1];
      return current
        ? put("scorecard", {
            ...base,
            innings: current,
            teamName: inningsTeamName(state, current, match?.team1_id),
            full: true,
          })
        : null;
    }
    case "partnership":
      return put("partnership", { ...base, variant: "card", strap: null });
    case "over_summary":
      return put("thisOver", { ...base, variant: "card", strap: null });
    case "result":
      return put("result", { ...base, innings });
    default:
      return null;
  }
}

const BREAKS: Partial<Record<LowerThirdStrapType, BreakKind>> = {
  drinks: "drinks",
  rain_delay: "rain_delay",
  timeout: "timeout",
  innings_break: "innings_break",
  powerplay: "powerplay",
};

/** What a lower third puts on air; null: nothing to say (a wicket ends the partnership it was about). */
export function strapGraphic(
  strap: ActiveLowerThirdStrap | null,
  base: ElementBaseProps,
): Graphic | null {
  if (!strap || strap.type === "none") return null;
  if (!strapText(strap, base.state, ballsPerOverOf(base.match))) return null;
  // The same element with another strap is an update, not another graphic.
  const put = <E extends OverlayElementId>(element: E, props: OverlayElementProps[E]) =>
    graphic(`strap-${element}`, element, "third", props);
  const kind = BREAKS[strap.type];
  if (kind) return put("breakStrap", { ...base, kind, variant: "strap", strap });
  switch (strap.type) {
    case "batsman":
      return put("batterLowerThird", { ...base, slot: "striker", variant: "strap", strap });
    case "last_wicket":
      return put("batterLowerThird", { ...base, slot: "last_out", variant: "strap", strap });
    case "bowler":
      return put("bowlerLowerThird", { ...base, variant: "strap", strap });
    case "new_batter":
      return put("newBatter", { ...base, strap });
    case "new_bowler":
      return put("newBowler", { ...base, strap });
    case "partnership":
      return put("partnership", { ...base, variant: "strap", strap });
    case "target":
      return put("chase", { ...base, strap });
    case "over_end":
      return put("thisOver", { ...base, variant: "strap", strap });
    case "win_predictor":
      return winPredictorFromLive(base.state)?.kind === "projection"
        ? put("projectedScore", { ...base, variant: "strap", strap })
        : put("winPredictor", { ...base, variant: "strap", strap });
    default:
      return put("message", { ...base, strap });
  }
}

/** A "single" message stands in for the score bar while it is up. */
export const strapHidesScoreBug = (strap: ActiveLowerThirdStrap | null): boolean =>
  strap?.type === "message" && strap.form === "single";
