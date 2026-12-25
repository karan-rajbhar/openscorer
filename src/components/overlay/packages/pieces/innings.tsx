"use client";

/** The cards of an innings: who made what, who bowled, how the wickets fell and the stands between them, and the innings of a match beside each other. */

import type { ReactNode } from "react";
import { formatFowOvers } from "~/lib/cricket";
import type { Innings, Match } from "~/lib/match-types";
import { ordinal, standDataOf } from "~/lib/stands";
import type { LiveMatchState } from "../../types";
import { useParts, type TableColumn } from "../parts";
import {
  ballsPerOverOf,
  ballsText,
  battersOf,
  batterStar,
  bestOf,
  bowlerFigures,
  bowlersOf,
  bowlerStar,
  cardInningsLabel,
  chaseLine,
  economyText,
  endOf,
  extrasParts,
  howOutForms,
  inningsBreakOf,
  inningsLeaders,
  inningsMark,
  isOpen,
  mainInnings,
  nameForms,
  overlayPhaseOf,
  oversText,
  oversWords,
  personMark,
  scoreText,
  standingOf,
  strikeRateText,
  superOverOf,
  teamForms,
  teamMarks,
  yetToBat,
  type MatchSide,
} from "../shared";
import { PartnershipStrap, useStand } from "./thirds";
import { headOf, joined, known, stakes, toChase, type Props } from "./words";

const number = (id: string, label: string, says: string, width: number, kind: TableColumn["kind"] = "quiet"): TableColumn => ({ id, label, says, kind, width, align: "right" });
const who = (label: string): TableColumn => ({ id: "name", label, kind: "name" });

const otherSide = (state: LiveMatchState, side: MatchSide) => teamMarks(state)[side.no === 1 ? 1 : 0];

/** Two halves of a card beside each other; `left`: how much wider the left one is. */
export const Halves = ({ left = 1, children }: { left?: number; children: ReactNode }) => (
  <div style={{ display: "grid", gridTemplateColumns: `minmax(0, ${left}fr) minmax(0, 1fr)`, gap: "12px 48px", alignItems: "start" }}>{children}</div>
);

/** What a side made of an innings, as a card's head and its foot say it. */
function madeIn(state: LiveMatchState, match: Match | null, innings: Innings) {
  const perOver = ballsPerOverOf(match);
  const open = isOpen(state, innings);
  const cut = state.dls_overs ? ` from ${state.dls_overs} overs` : "";
  return {
    sub: joined(cardInningsLabel(innings.innings_number, state), open && !!state.target_runs && `Target ${state.target_runs}${cut}`),
    figure: { value: scoreText(innings.total_runs, innings.total_wickets), note: [oversWords(innings.total_balls, perOver), innings.declared && "declared"].filter(Boolean).join(", ") },
    foot: {
      facts: known(
        ["Extras", innings.total_balls ? innings.extras_total : null, { note: extrasParts(innings) }],
        ["Run rate", economyText(innings.total_runs, innings.total_balls, perOver)],
        ["Needed", open ? chaseLine(state, perOver)?.requiredRate?.toFixed(2) : null, { note: "an over" }],
      ),
      end: open ? stakes(state, match) : null,
    },
  };
}

interface TableOf {
  state: LiveMatchState;
  match: Match | null;
  innings: Innings;
  side: MatchSide;
  /** The other table stands beside it. */
  half?: boolean;
}

function Batting({ state, match, innings, side, half }: TableOf) {
  const P = useParts();
  const open = isOpen(state, innings);
  const rows = battersOf(innings).map((b) => {
    const isIn = !b.is_out && b.dismissal_type !== "retired_hurt";
    return {
      id: b.id,
      side: side.no,
      tone: isIn ? ("now" as const) : undefined,
      mark: open && !!b.is_striker,
      person: isIn && !half ? personMark(match, b.user_id, b.user?.full_name, side.no) : null,
      cells: { name: nameForms(b.user?.full_name ?? "Batter"), how: howOutForms(match, innings, b), runs: b.runs_scored, balls: b.balls_faced, fours: b.fours, sixes: b.sixes, rate: strikeRateText(b.runs_scored, b.balls_faced) },
    };
  });
  // Three bat in a super over: nobody else waits.
  const superOver = innings.innings_number > 2 && state.innings_per_side !== 2;
  const waiting = superOver ? [] : yetToBat(match, innings, side.no);
  return (
    <div>
      <P.Table
        label={`${side.name} batting`}
        dense={half || rows.length > 9}
        columns={[
          who("Batter"),
          { id: "how", label: "", says: "How out", kind: "text" },
          number("runs", "R", "Runs", half ? 60 : 84, "figure"),
          number("balls", "B", "Balls", half ? 56 : 76),
          number("fours", "4s", "Fours", half ? 44 : 60),
          number("sixes", "6s", "Sixes", half ? 44 : 60),
          number("rate", "SR", "Strike rate", half ? 84 : 110),
        ]}
        rows={rows}
      />
      {waiting.length > 0 && <P.Names label={open ? "Yet to bat" : "Did not bat"} names={waiting} />}
    </div>
  );
}

function Bowling({ state, match, innings, side, half }: TableOf) {
  const P = useParts();
  const perOver = ballsPerOverOf(match);
  const rows = bowlersOf(innings).map((b) => ({
    id: b.id,
    side: side.no,
    tone: isOpen(state, innings) && b.is_current_bowler ? ("now" as const) : undefined,
    cells: { name: nameForms(b.user?.full_name ?? "Bowler"), overs: oversText(b.balls_bowled, perOver), maidens: b.maidens ?? 0, runs: b.runs_conceded, wickets: b.wickets_taken, economy: economyText(b.runs_conceded, b.balls_bowled, perOver) },
  }));
  return (
    <P.Table
      label={`${side.name} bowling`}
      dense={half || rows.length > 9}
      columns={[
        who("Bowler"),
        number("overs", "O", "Overs", half ? 64 : 110),
        number("maidens", "M", "Maidens", half ? 40 : 90),
        number("runs", "R", "Runs", half ? 56 : 90),
        number("wickets", "W", "Wickets", half ? 44 : 90, "figure"),
        number("economy", "Econ", "Economy", half ? 84 : 130),
      ]}
      rows={rows}
    />
  );
}

/** The two at the crease, the better one first; of an innings that is over the one who made the most. */
function batterStars(state: LiveMatchState, match: Match | null, innings: Innings) {
  const made = battersOf(innings).filter((b) => b.runs_scored > 0).sort((a, b) => b.runs_scored - a.runs_scored);
  const still = isOpen(state, innings) ? made.filter((b) => !b.is_out && b.is_current_batsman) : [];
  return (still.length ? still : made.slice(0, 1)).map((b) => batterStar(match, b));
}

export function Scorecard(p: Props<"scorecard">) {
  const P = useParts();
  const { state, match, innings, teamName, full } = p;
  const side = inningsMark(state, match, innings);
  const of = { state, match, innings, side };
  return (
    <P.Card
      {...headOf(p)}
      {...madeIn(state, match, innings)}
      label={`${teamName} batting`}
      side={side.no}
      crest={side}
      title={teamForms(teamName, side.code)}
      size={full ? "wide" : "mid"}
      stars={full ? [] : batterStars(state, match, innings)}
    >
      {full ? (
        <Halves left={1.45}>
          <Batting {...of} half />
          <Bowling {...of} side={otherSide(state, side)} half />
        </Halves>
      ) : (
        <Batting {...of} />
      )}
    </P.Card>
  );
}

export function BowlingCard(p: Props<"bowlingCard">) {
  const P = useParts();
  const { state, match, innings, teamName } = p;
  if (!bowlersOf(innings).length) return null;
  const bat = inningsMark(state, match, innings);
  const side = otherSide(state, bat);
  const [best] = inningsLeaders(innings, 1, 1).bowlers;
  const { sub, figure, foot } = madeIn(state, match, innings);
  return (
    <P.Card
      {...headOf(p)}
      label={`${teamName} bowling`}
      side={side.no}
      crest={side}
      title={teamForms(teamName, side.code)}
      sub={joined("Bowling", sub)}
      figure={{ ...figure, label: bat.code }}
      foot={foot}
      stars={best?.wickets_taken ? [bowlerStar(match, best, ballsPerOverOf(match))] : []}
    >
      <Bowling state={state} match={match} innings={innings} side={side} />
    </P.Card>
  );
}

export function FallOfWickets(p: Props<"fallOfWickets">) {
  const P = useParts();
  const { state, match, innings, teamName } = p;
  const fell = [...(innings.fall_of_wickets ?? [])].sort((a, b) => a.wicket_number - b.wicket_number);
  if (!fell.length) return null;
  const side = inningsMark(state, match, innings);
  const { sub, figure, foot } = madeIn(state, match, innings);
  const rows = fell.map((f) => {
    const b = innings.batting_performances?.find((x) => x.user_id === f.batsman_out_id);
    return {
      id: f.id,
      side: side.no,
      cells: {
        wicket: ordinal(f.wicket_number),
        score: scoreText(f.runs_at_fall, f.wicket_number),
        name: nameForms(b?.user?.full_name ?? f.batsman?.full_name ?? "Batter"),
        made: b && `${b.runs_scored} from ${ballsText(b.balls_faced)}`,
        over: formatFowOvers(f.overs_at_fall, ballsPerOverOf(match)),
        stand: innings.partnerships?.find((x) => x.wicket_number === f.wicket_number)?.runs,
      },
    };
  });
  return (
    <P.Card {...headOf(p)} label={`${teamName}, fall of wickets`} side={side.no} crest={side} title={teamForms(teamName, side.code)} sub={joined("Fall of wickets", sub)} figure={figure} foot={foot}>
      <P.Table
        label="Fall of wickets"
        dense={rows.length > 9}
        columns={[
          { id: "wicket", label: "", says: "Wicket", kind: "quiet", width: 80 },
          number("score", "Score", "Score", 130, "figure"),
          who("Out"),
          { id: "made", label: "Made", kind: "text", width: 240 },
          number("over", "Over", "Over", 110),
          number("stand", "Stand", "Partnership", 130),
        ]}
        rows={rows}
      />
    </P.Card>
  );
}

function PartnershipCard({ split, ...p }: Props<"partnership"> & { split: boolean }) {
  const P = useParts();
  const { state, match } = p;
  const stand = useStand(state, match);
  if (!stand) return null;
  const [one, two] = stand.people;
  const side = one!.side;
  const innings = match?.innings?.find((i) => i.innings_number === state.innings_number);
  const all = split && innings ? standDataOf(innings, true) : [];
  const head = { ...headOf(p), label: "Partnership", side };
  if (all.length > 1) {
    const rows = all.map((s) => {
      const made = (short: (name: string) => string) => s.names.map((name, i) => [short(name), s.shares?.[i]!.runs].join(" ").trim()).join(", ");
      return {
        id: s.key,
        side,
        tone: s.live ? ("now" as const) : s.best ? ("best" as const) : undefined,
        cells: { wicket: ordinal(s.wicket), name: [made((n) => n), made((n) => nameForms(n).at(-1) ?? n)], runs: s.runs, balls: s.balls },
      };
    });
    return (
      <P.Card {...head} {...madeIn(state, match, innings!)} title="Partnerships" crest={inningsMark(state, match, innings!)}>
        <P.Table
          label="Partnerships"
          dense={rows.length > 9}
          columns={[{ id: "wicket", label: "", says: "Wicket", kind: "quiet", width: 80 }, who("Batters"), number("runs", "Runs", "Runs", 120, "figure"), number("balls", "Balls", "Balls", 120)]}
          rows={rows}
        />
      </P.Card>
    );
  }
  return (
    <P.Card
      {...head}
      size="slim"
      title={stand.title}
      sub={stand.wicket}
      figure={stand.began ? { value: String(stand.runs), note: ballsText(stand.balls) } : null}
      foot={{ facts: known(["Run rate", stand.runRate?.toFixed(2)], ["Score", scoreText(state.total_runs, state.total_wickets)]), end: stakes(state, match) }}
    >
      <Halves>
        {[one!, two!].map((person, i) => (
          <div key={i} style={{ display: "grid", justifyItems: "center" }}>
            <P.Portrait person={person} width={300} height={300} />
          </div>
        ))}
      </Halves>
      {stand.share && <P.Share {...stand.share} size="card" />}
    </P.Card>
  );
}

export const Partnership = (p: Props<"partnership">) => (p.variant === "strap" ? <PartnershipStrap {...p} /> : <PartnershipCard {...p} split={p.variant === "split"} />);

/** The best of an innings beside each other: who made the runs, who took the wickets. */
function Leaders({ state, match, innings, most }: Pick<TableOf, "state" | "match" | "innings"> & { most: number }) {
  const P = useParts();
  const side = inningsMark(state, match, innings);
  const bowl = otherSide(state, side);
  const { batters, bowlers } = inningsLeaders(innings, most, most);
  return (
    <Halves>
      <P.People
        label={`${side.name}, most runs`}
        side={side.no}
        people={batters.map((b) => ({ id: b.id, name: nameForms(b.user?.full_name ?? "Batter"), figure: `${b.runs_scored}${b.is_out ? "" : "*"}`, note: String(b.balls_faced) }))}
      />
      <P.People
        label={`${bowl.name}, most wickets`}
        side={bowl.no}
        people={bowlers.map((b) => ({ id: b.id, name: nameForms(b.user?.full_name ?? "Bowler"), figure: bowlerFigures(b.wickets_taken, b.runs_conceded), note: oversText(b.balls_bowled, ballsPerOverOf(match)) }))}
      />
    </Halves>
  );
}

/** The player of the match, or who did most in these innings. */
export function starsOf(state: LiveMatchState, match: Match | null, innings: readonly Innings[]) {
  const award = overlayPhaseOf(state) === "done" ? match?.player_of_the_match : null;
  const theirs = <T extends { user_id: string }>(rows: T[] | undefined) => rows?.filter((r) => !award || r.user_id === award.id);
  const star = bestOf(match, innings.map((i) => ({ ...i, batting_performances: theirs(i.batting_performances), bowling_performances: theirs(i.bowling_performances) })), ballsPerOverOf(match));
  return star ? [{ ...star, label: award && "Player of the match" }] : [];
}

export function MatchSummary(p: Props<"matchSummary">) {
  const P = useParts();
  const { state, match } = p;
  const innings = mainInnings(state, p.innings).filter((i) => i.total_balls > 0 || i.is_completed);
  if (!innings.length) return null;
  const done = overlayPhaseOf(state) === "done";
  const { result, why } = endOf(state);
  // Four innings of a Test, two by two.
  const Grid = innings.length > 2 ? Halves : "div";
  return (
    <P.Card
      {...headOf(p)}
      label="Match summary"
      side={null}
      title={done ? result : "Match summary"}
      sub={done ? why : null}
      size="wide"
      stars={starsOf(state, match, innings)}
      foot={{ facts: teamMarks(state).flatMap((t) => known([`${t.code} super over`, superOverOf(state, match, t.no)])), end: done ? null : stakes(state, match) }}
    >
      <Grid>
        {innings.map((i) => {
          const side = inningsMark(state, match, i);
          return (
            <div key={i.id}>
              <P.Banner side={side.no} crest={side} text={teamForms(side.name, side.code)} figure={madeIn(state, match, i).figure} />
              <Leaders state={state} match={match} innings={i} most={innings.length > 2 ? 2 : 3} />
            </div>
          );
        })}
      </Grid>
    </P.Card>
  );
}

export function InningsBreak(p: Props<"inningsBreak">) {
  const P = useParts();
  const { state, match } = p;
  const over = inningsBreakOf(state, p.innings);
  if (!over) return null;
  const { innings, target } = over;
  const side = inningsMark(state, match, innings);
  const next = otherSide(state, side);
  const { sub, figure, foot } = madeIn(state, match, innings);
  const need = target ? toChase(state, match, next, target) : standingOf(state, match);
  return (
    <P.Card {...headOf(p)} label="Innings break" side={side.no} crest={side} title={teamForms(side.name, side.code)} sub={joined("Innings break", sub)} figure={figure} stars={starsOf(state, match, [innings])} foot={foot}>
      {need && <P.Banner side={next.no} text={need} />}
      <Leaders state={state} match={match} innings={innings} most={3} />
    </P.Card>
  );
}
