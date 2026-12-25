import { inningsChoices } from "~/lib/ball-feed";
import { inningsBalls } from "~/lib/match-charts";
import { allInnings } from "~/lib/match-report";
import type { BallEvent, Match } from "~/lib/match-types";
import { notDrawn, placeShots, SECTORS, type PlacedShot, type SectorInfo } from "~/lib/wagon-wheel-utils";

/** An innings to draw the shots of, and who hit them. */
export interface ShotSide {
  id: string;
  /** As the other tabs name it: "RTG 156/7". */
  label: string;
  batters: { id: string; name: string; note: string }[];
  balls: BallEvent[];
}

const KINDS = [["four", "Fours"], ["six", "Sixes"], ["rest", "Other runs"], ["wicket", "Wickets"]] as const;
export type ShotKind = (typeof KINDS)[number][0];

export interface ShotField {
  shots: (PlacedShot<BallEvent> & { kind: ShotKind })[];
  /** What the lines are, of those there are. */
  kinds: { key: ShotKind; label: string }[];
  /** The runs of each part. */
  parts: (SectorInfo & { runs: number })[];
  off: number;
  leg: number;
  /** What it leaves out. */
  note: string | null;
  /** The parts in words, the best first. */
  said: string;
}

/** Whatever may be chosen leads to a picture: no innings and no batter without a shot that has a place. */
export function shotSidesOf(match: Match, log: BallEvent[] | null | undefined): ShotSide[] {
  const told = allInnings(match);
  return inningsChoices(match).flatMap(({ id, label }) => {
    const balls = inningsBalls(match.innings?.find((i) => i.id === id), log);
    const hit = new Set(placeShots(balls).map((b) => b.batsman_id));
    if (hit.size === 0) return [];
    const batters = told.find((i) => i.id === id)!.batters.flatMap((b) => (b.userId && hit.has(b.userId) ? [{ id: b.userId, name: b.name, note: `${b.runs} off ${b.balls}` }] : []));
    return [{ id, label, batters, balls }];
  });
}

const sum = (shots: readonly { runs_scored: number }[]) => shots.reduce((n, s) => n + s.runs_scored, 0);

/** Coloured as on the site (`shotStyle`). */
const kindOf = (b: BallEvent): ShotKind => (b.is_wicket ? "wicket" : b.runs_scored >= 6 ? "six" : b.runs_scored >= 4 ? "four" : "rest");

/** What is drawn of a side, or of one of its batters: the same lines as on the site. */
export function fieldOf(side: ShotSide, batter: string | null): ShotField {
  const balls = batter ? side.balls.filter((b) => b.batsman_id === batter) : side.balls;
  const shots = placeShots(balls).map((s) => ({ ...s, kind: kindOf(s) }));
  const parts = SECTORS.map((part) => ({ ...part, runs: sum(shots.filter((s) => s.sector.id === part.id)) }));
  return {
    shots,
    kinds: KINDS.filter(([key]) => shots.some((s) => s.kind === key)).map(([key, label]) => ({ key, label })),
    parts,
    off: sum(shots.filter((s) => s.sector.side === "off")),
    leg: sum(shots.filter((s) => s.sector.side === "leg")),
    note: notDrawn(balls),
    said: parts.filter((p) => p.runs > 0).sort((a, b) => b.runs - a.runs).map((p) => `${p.label} ${p.runs}`).join(", "),
  };
}
