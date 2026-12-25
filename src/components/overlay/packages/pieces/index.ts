/**
 * The graphics every look has without drawing them: put together from its
 * parts (`../parts.ts`), one file for each kind. A look adds what it draws by
 * hand: `elements: { ...PIECES, scoreBug, sting, matchIntro, sponsors, ticker }`.
 */
import type { ElementMotion, OverlayElementId, PackageElements } from "../types";
import { Comparison, RunRates, RunsPerOver, WagonWheel, Worm } from "./charts";
import { BowlingCard, FallOfWickets, InningsBreak, MatchSummary, Partnership, Scorecard } from "./innings";
import { BreakStrap, PlayerOfTheMatch, PlayerProfile, PlayingXi, ProjectedScore, Result, ThisOver, Toss, WinPredictor } from "./match";
import { BatterLowerThird, BowlerLowerThird, Chase, Message, NewBatter, NewBowler } from "./thirds";
import { Leaderboard, NextFixture, PointsTable, SponsorWall } from "./tournament";

/** What a look draws by hand. */
export type ByHand = "scoreBug" | "sting" | "matchIntro" | "sponsors" | "ticker";

export const PIECES: Omit<PackageElements, ByHand> = {
  batterLowerThird: BatterLowerThird,
  bowlerLowerThird: BowlerLowerThird,
  newBatter: NewBatter,
  newBowler: NewBowler,
  partnership: Partnership,
  chase: Chase,
  thisOver: ThisOver,
  scorecard: Scorecard,
  bowlingCard: BowlingCard,
  fallOfWickets: FallOfWickets,
  playingXi: PlayingXi,
  toss: Toss,
  playerProfile: PlayerProfile,
  pointsTable: PointsTable,
  leaderboard: Leaderboard,
  nextFixture: NextFixture,
  result: Result,
  matchSummary: MatchSummary,
  inningsBreak: InningsBreak,
  playerOfTheMatch: PlayerOfTheMatch,
  winPredictor: WinPredictor,
  projectedScore: ProjectedScore,
  breakStrap: BreakStrap,
  message: Message,
  sponsorWall: SponsorWall,
  comparison: Comparison,
  runsPerOver: RunsPerOver,
  worm: Worm,
  runRates: RunRates,
  wagonWheel: WagonWheel,
};

/** Lower thirds; those that may also be a card come in as one. */
const THIRDS: readonly OverlayElementId[] = ["batterLowerThird", "bowlerLowerThird", "newBatter", "newBowler", "partnership", "chase", "thisOver", "winPredictor", "projectedScore", "breakStrap"];

/** The pieces' motion, from a look's own for its three kinds. */
export const pieceMotion = ({ card, third, line }: Record<"card" | "third" | "line", ElementMotion>): Partial<Record<OverlayElementId, ElementMotion>> =>
  Object.fromEntries((Object.keys(PIECES) as OverlayElementId[]).map((id) => [id, id === "message" ? line : THIRDS.includes(id) ? third : card]));
