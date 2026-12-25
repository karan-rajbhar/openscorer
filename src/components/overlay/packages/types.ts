/**
 * A look: everything a match's stream can show (the score bar, lower thirds,
 * event cards, full cards, charts), drawn in one hand and chosen by the
 * scene's theme id.
 *
 * A look has a component for every one of the {@link OVERLAY_ELEMENTS}, its
 * palette (the `--ov-*` variables shared parts read, plus its own), its
 * type and its motion (enter / exit / update for each element).
 *
 * Element components are pure: they draw what their props say, placed on the
 * 1920x1080 canvas by themselves (`fixed`; the stage's canvas). The stage
 * decides what is on air, never lets two of them lie over each other, keeps
 * one mounted while its exit plays and passes the latest live row.
 *
 * `shared/layout.ts` has the sizes every look keeps to.
 */

import type { ComponentType, CSSProperties } from "react";
import type { Innings, Match } from "~/lib/match-types";
import type { OverlayPalette, OwnColours } from "../overlay-themes";
import type { PlayerProfile } from "../overlay-data";
import type { LookParts } from "./parts";
import type { OverlayPhase, PlayerSlot } from "./shared/facts";
import type {
  ActiveEventSting,
  ActiveLowerThirdStrap,
  FixtureSnapshot,
  LayoutMode,
  LeaderboardSnapshot,
  LiveMatchState,
  OverlaySnapshots,
  PointsTableSnapshot,
  SponsorItem,
} from "../types";

/** Every element a look draws, in the gallery's order. */
export const OVERLAY_ELEMENTS = [
  "scoreBug",
  "batterLowerThird",
  "bowlerLowerThird",
  "newBatter",
  "newBowler",
  "partnership",
  "chase",
  "thisOver",
  "sting",
  "scorecard",
  "bowlingCard",
  "fallOfWickets",
  "playingXi",
  "toss",
  "matchIntro",
  "playerProfile",
  "pointsTable",
  "leaderboard",
  "nextFixture",
  "result",
  "matchSummary",
  "inningsBreak",
  "playerOfTheMatch",
  "winPredictor",
  "projectedScore",
  "breakStrap",
  "message",
  "sponsors",
  "sponsorWall",
  "ticker",
  "runsPerOver",
  "worm",
  "runRates",
  "wagonWheel",
] as const;

export type OverlayElementId = (typeof OVERLAY_ELEMENTS)[number];

/** What every element gets. */
export interface ElementBaseProps {
  /** The live row (held while the producer holds the overlay). */
  state: LiveMatchState;
  /** The page's match, its innings kept current while a card shows them. */
  match: Match | null;
  /** Points table, leaders, next match, tournament figures. */
  snapshots: OverlaySnapshots | null;
  /** Where the score bar sits: lower thirds keep clear of it. */
  layout: LayoutMode;
  /**
   * The sponsor whose turn it is. The corner shows them (`sponsors`); a full
   * card covers the corner, so it shows them itself, where it has room.
   */
  sponsor: SponsorItem | null;
}

/** Event cards, by what happened. */
export type StingKind =
  | "four"
  | "six"
  | "wicket"
  | "fifty"
  | "hundred"
  | "three_for"
  | "five_for"
  | "hat_trick"
  | "free_hit"
  | "milestone";

/** A stoppage or phase strap. */
export type BreakKind =
  | "drinks"
  | "rain_delay"
  | "timeout"
  | "innings_break"
  | "powerplay";

type StrapOrCard = "strap" | "card";

/** Each element's props. */
export interface OverlayElementProps {
  scoreBug: ElementBaseProps & {
    /** A producer's short line for the info strip ("Brought to you by ..."). */
    sponsorLine: string | null;
    /**
     * The producer's running text: it runs in the strip, in place of the facts
     * that take turns there (what the chase needs stays).
     */
    ticker: string | null;
    marginOffsetPx: number;
    phase: OverlayPhase;
  };
  /** Strap: the producer's lower third; figures: the suite's figures card. */
  batterLowerThird: ElementBaseProps & {
    slot: Exclude<PlayerSlot, "bowler">;
    variant: "strap" | "figures";
    strap: ActiveLowerThirdStrap | null;
  };
  bowlerLowerThird: ElementBaseProps & {
    variant: "strap" | "figures";
    strap: ActiveLowerThirdStrap | null;
  };
  newBatter: ElementBaseProps & { strap: ActiveLowerThirdStrap };
  newBowler: ElementBaseProps & { strap: ActiveLowerThirdStrap };
  /** Strap, full card, or the suite's split of runs between the batters. */
  partnership: ElementBaseProps & {
    variant: "strap" | "card" | "split";
    strap: ActiveLowerThirdStrap | null;
  };
  /** Target, runs needed from balls, rates. */
  chase: ElementBaseProps & { strap: ActiveLowerThirdStrap | null };
  /** Strap at the end of an over, or the full "this over" card. */
  thisOver: ElementBaseProps & {
    variant: StrapOrCard;
    strap: ActiveLowerThirdStrap | null;
  };
  /** The live row may be missing (a producer's card before any score). */
  sting: Omit<ElementBaseProps, "state"> & {
    state: LiveMatchState | null;
    sting: ActiveEventSting;
    kind: StingKind;
  };
  /** A batting card; `full` adds the bowling card beside it. */
  scorecard: ElementBaseProps & {
    innings: Innings;
    teamName: string;
    full: boolean;
  };
  bowlingCard: ElementBaseProps & { innings: Innings; teamName: string };
  fallOfWickets: ElementBaseProps & { innings: Innings; teamName: string };
  /** One side (1 / 2) or both (null). */
  playingXi: ElementBaseProps & { side: 1 | 2 | null };
  toss: ElementBaseProps;
  matchIntro: ElementBaseProps;
  playerProfile: ElementBaseProps & {
    slot: PlayerSlot;
    mode: "career" | "tournament";
    /** Career figures already at hand (the gallery); else read when shown. */
    profile?: PlayerProfile | null;
  };
  pointsTable: ElementBaseProps & { table: PointsTableSnapshot };
  leaderboard: ElementBaseProps & { board: LeaderboardSnapshot };
  nextFixture: ElementBaseProps & { fixture: FixtureSnapshot };
  result: ElementBaseProps & { innings: Innings[] };
  matchSummary: ElementBaseProps & { innings: Innings[] };
  inningsBreak: ElementBaseProps & { innings: Innings[] };
  playerOfTheMatch: ElementBaseProps & { innings: Innings[] };
  winPredictor: ElementBaseProps & {
    variant: StrapOrCard;
    strap: ActiveLowerThirdStrap | null;
  };
  projectedScore: ElementBaseProps & {
    variant: StrapOrCard;
    strap: ActiveLowerThirdStrap | null;
  };
  breakStrap: ElementBaseProps & {
    kind: BreakKind;
    variant: StrapOrCard;
    strap: ActiveLowerThirdStrap | null;
  };
  /** The producer's notice: custom, message (single / double / baseline), commentary. */
  message: ElementBaseProps & { strap: ActiveLowerThirdStrap };
  /** The corner: the sponsor whose turn it is. Another turn is an update. */
  sponsors: ElementBaseProps & { sponsor: SponsorItem };
  /** All of them on a full card: "Our sponsors". */
  sponsorWall: ElementBaseProps & { sponsors: SponsorItem[] };
  /** The running text where no bar carries it: without a bar, and beside the corner. */
  ticker: ElementBaseProps & { text: string };
  runsPerOver: ElementBaseProps;
  worm: ElementBaseProps;
  runRates: ElementBaseProps;
  wagonWheel: ElementBaseProps & { batterId: string | null };
}

export type ElementComponent<E extends OverlayElementId> = ComponentType<
  OverlayElementProps[E]
>;

export type PackageElements = {
  [E in OverlayElementId]: ElementComponent<E>;
};

/** One transition: WAAPI keyframes and timing. */
export interface MotionSpec {
  keyframes: Keyframe[];
  durationMs: number;
  easing?: string;
  delayMs?: number;
}

/**
 * An element's motion. `enter` plays on mount, `exit` before unmount (the
 * stage keeps the element mounted until it ends), `update` whenever the
 * element's `motionKey` changes while on air (a new score, a new strap).
 */
export interface ElementMotion {
  enter?: MotionSpec;
  exit?: MotionSpec;
  update?: MotionSpec;
}

/** What a look's palette and variables are computed from. */
export interface PaletteContext {
  state: LiveMatchState | null;
  /** The producer's own two colours in place of the look's; null: its own. */
  colours: OwnColours | null;
}

/** A package's typography. Google Fonts only (`next/font/google`). */
export interface PackageFonts {
  /**
   * Class names that define the fonts' CSS variables (`next/font`
   * `.variable`s, with `preload: false` so only overlays fetch them);
   * the stage puts them on its root.
   */
  className?: string;
  /** font-family values for the package's own components. */
  display?: string;
  text?: string;
  figures?: string;
}

export interface BroadcastPackage {
  /** The theme id that selects it (`packages/manifest.ts`). */
  id: string;
  /** The `--ov-*` palette that shared parts read (the hold screen). */
  palette: (ctx: PaletteContext) => OverlayPalette;
  /** Extra CSS variables for the package's own components. */
  vars?: (ctx: PaletteContext) => Record<string, string>;
  fonts?: PackageFonts;
  /** Motion per element; none: the element appears and goes at once. */
  motion?: Partial<Record<OverlayElementId, ElementMotion>>;
  /** What the shared pieces are put together from (`parts.ts`). */
  parts?: LookParts;
  elements: PackageElements;
}

/** The stage root's style for a package (palette, variables, fonts). */
export type PackageRootStyle = CSSProperties;
