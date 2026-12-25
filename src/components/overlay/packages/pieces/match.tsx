"use client";

/** The cards of the match: who plays, the toss, one player, where it is going, why play has stopped and how it ended. */

import { goingOn } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import { ordinal } from "~/lib/stands";
import { usePlayerProfile } from "../../overlay-data";
import type { LiveMatchState } from "../../types";
import { useParts, type FactItem, type VersusHalf } from "../parts";
import {
  ballsPerOverOf, ballsText, battingMarks, bowlerFigures, bowlerNow, economyText, endOf, estimateOf, inningsBreakOf, inningsMark, madeBy, mainInnings, nameForms, overlayPhaseOf,
  overSlotsLeft, oversWords, overTokens, personMark, playerInSlot, playerTeamOf, playingXi, projectedTotals, scoreText, strikeRateText, superOverOf, teamForms, teamMarks, thisOverBalls,
  tossLineOf, winnerMark, withCodes, type MatchSide,
} from "../shared";
import type { BreakKind } from "../types";
import { Halves, starsOf } from "./innings";
import { ProjectedScoreStrap, ThisOverStrap, WinPredictorStrap } from "./thirds";
import { careerFigures, headOf, joined, known, recordOf, stakes, toChase, wordsOf, type Props } from "./words";

/** Both sides facing each other, with what there is to say of each. */
function facing(state: LiveMatchState, say: (side: MatchSide) => Omit<VersusHalf, "team">): { left: VersusHalf; right: VersusHalf } {
  const [left, right] = teamMarks(state);
  return { left: { team: left, ...say(left) }, right: { team: right, ...say(right) } };
}

/** What a side made, in how many overs, and in a super over. */
function scoreOfSide(state: LiveMatchState, match: Match | null, side: MatchSide): Omit<VersusHalf, "team"> {
  const made = madeBy(state, match, side);
  const extra = superOverOf(state, match, side.no);
  return { value: made?.score, note: joined(made?.overs && `${made.overs} overs`, extra && `Super over ${extra}`) };
}

const ROLE: Partial<Record<string, string>> = { captain: "c", vice_captain: "vc", wicket_keeper: "wk" };

export function PlayingXi(p: Props<"playingXi">) {
  const P = useParts();
  const { state, match } = p;
  const sides = teamMarks(state).flatMap((side) => {
    const players = playingXi(match?.[`team${side.no}`]?.team_players);
    return players.length && (!p.side || p.side === side.no) ? [{ side, players }] : [];
  });
  const [one, two] = sides;
  if (!one) return null;
  // Thirteen a side, or eight: no "XI".
  const name = sides.every((s) => s.players.length === 11) ? "Playing XI" : "Who plays";
  const people = ({ side, players }: typeof one, columns: 1 | 2) => (
    <P.People
      label={`${side.name}, who plays`}
      side={side.no}
      photos
      columns={columns}
      people={players.map((t) => ({ id: t.user_id, name: nameForms(t.user?.full_name ?? "Player"), mark: ROLE[t.role_in_team ?? ""], photo: t.user?.avatar_url }))}
    />
  );
  if (!two) {
    return (
      <P.Card {...headOf(p)} label={`${one.side.name}, ${name}`} side={one.side.no} crest={one.side} title={teamForms(one.side.name, one.side.code)} sub={name}>
        {people(one, 2)}
      </P.Card>
    );
  }
  return (
    <P.Card {...headOf(p)} label={name} side={null} title={name} size="wide">
      <Halves>
        {sides.map((s) => (
          <div key={s.side.no}>
            <P.Banner side={s.side.no} crest={s.side} text={teamForms(s.side.name, s.side.code)} />
            {people(s, s.players.length > 11 ? 2 : 1)}
          </div>
        ))}
      </Halves>
    </P.Card>
  );
}

export function Toss(p: Props<"toss">) {
  const P = useParts();
  const { state, match } = p;
  const line = tossLineOf(state, match);
  if (!line) return null;
  const won = state.toss_winner_team_id === match?.team1_id ? 1 : 2;
  const bats = (side: MatchSide) => (side.no === won) === (state.toss_decision !== "bowl");
  return (
    <P.Card {...headOf(p)} label="Toss" side={won} title={withCodes(state, line)} sub={state.venue} foot={{ facts: known(["Umpires", [state.umpire1_name, state.umpire2_name].filter(Boolean).join(" and ")]) }}>
      <P.Versus {...facing(state, (side) => ({ value: bats(side) ? "Bats first" : "Bowls first", strong: side.no === won }))} />
    </P.Card>
  );
}

export function Result(p: Props<"result">) {
  const P = useParts();
  const { state, match } = p;
  if (overlayPhaseOf(state) !== "done") return null;
  const { result, why } = endOf(state);
  const won = winnerMark(state);
  return (
    <P.Card {...headOf(p)} label="Result" side={won?.no ?? null} title={result} sub={why ?? (match && goingOn(match)) ?? state.venue} stars={starsOf(state, match, p.innings)}>
      <P.Versus {...facing(state, (side) => ({ ...scoreOfSide(state, match, side), strong: side.no === won?.no }))} />
    </P.Card>
  );
}

export function PlayerOfTheMatch(p: Props<"playerOfTheMatch">) {
  const P = useParts();
  const { state, match } = p;
  const best = match?.player_of_the_match;
  if (!best) return null;
  const perOver = ballsPerOverOf(match);
  const innings = mainInnings(state, p.innings);
  const bat = innings.flatMap((i) => i.batting_performances ?? []).filter((b) => b.user_id === best.id);
  const bowl = innings.flatMap((i) => i.bowling_performances ?? []).filter((b) => b.user_id === best.id);
  const sum = <T,>(rows: T[], of: (row: T) => number) => rows.reduce((n, row) => n + of(row), 0);
  const [runs, faced] = [sum(bat, (b) => b.runs_scored), sum(bat, (b) => b.balls_faced)];
  const [wickets, bowled] = [sum(bowl, (b) => b.wickets_taken), sum(bowl, (b) => b.balls_bowled)];
  // Both innings of a Test: "104 & 56*".
  const batting = { value: bat.map((b) => `${b.runs_scored}${b.is_out ? "" : "*"}`).join(" & "), note: ballsText(faced) };
  const bowling = { value: bowl.map((b) => bowlerFigures(b.wickets_taken, b.runs_conceded)).join(" & "), note: oversWords(bowled, perOver) };
  const batter = runs >= wickets * 20;
  const side = teamMarks(state).find((t) => t.no === playerTeamOf(match, best.id)) ?? null;
  return (
    <P.Hero
      {...headOf(p)}
      label="Player of the match"
      person={personMark(match, best.id, best.full_name)}
      side={side?.no ?? null}
      crest={side}
      title={nameForms(best.full_name)}
      sub="Player of the match"
      figure={batter ? (runs ? batting : null) : bowling}
      facts={
        batter
          ? known(["Fours", sum(bat, (b) => b.fours) || null], ["Sixes", sum(bat, (b) => b.sixes) || null], ["Strike rate", strikeRateText(runs, faced)], ["Bowling", wickets ? bowling.value : null, bowling])
          : known(["Economy", economyText(sum(bowl, (b) => b.runs_conceded), bowled, perOver)], ["Maidens", sum(bowl, (b) => b.maidens ?? 0) || null], ["Batting", runs ? batting.value : null, batting])
      }
    />
  );
}

export function PlayerProfile(p: Props<"playerProfile">) {
  const P = useParts();
  const { state, match, snapshots, slot } = p;
  const career = p.mode === "career";
  const who = playerInSlot(state, slot);
  const read = usePlayerProfile(state, career && !p.profile ? who.id : null, true);
  const profile = p.profile ?? read.profile;
  const figures = career ? careerFigures(profile.career) : snapshots?.series?.[who.id ?? ""];
  // One who bowls now may have made their name with the bat.
  const record = recordOf(figures, who.bowler) ?? recordOf(figures, !who.bowler);
  if (!who.name || !record) return null;
  const { bat, bowl } = battingMarks(state);
  const side = who.bowler ? bowl : bat;
  const person = personMark(match, who.id, who.name, side.no);
  return (
    <P.Hero
      {...headOf(p)}
      label={`${who.name}, ${career ? "career" : "this tournament"}`}
      person={{ ...person, photo: profile.avatarUrl ?? person.photo }}
      side={side.no}
      crest={side}
      title={nameForms(who.name)}
      sub={career ? "Career" : "This tournament"}
      figure={{ value: String(record.main.value), note: record.main.label.toLowerCase() }}
      facts={record.facts}
    />
  );
}

function ThisOverCard(p: Props<"thisOver">) {
  const P = useParts();
  const { state, match } = p;
  const perOver = ballsPerOverOf(match);
  const bowler = bowlerNow(state, perOver);
  const tokens = overTokens(state);
  if (!tokens.length) return null;
  const { bowl } = battingMarks(state);
  const runs = state.this_over_runs ?? 0;
  return (
    <P.Card
      {...headOf(p)}
      label="This over"
      side={bowl.no}
      crest={bowl}
      title={bowler ? nameForms(bowler.name) : "This over"}
      sub={`${ordinal((state.current_over ?? 0) + 1)} over`}
      figure={{ value: String(runs), note: runs === 1 ? "run" : "runs" }}
      size="slim"
      foot={{ facts: known(["Bowling", bowler?.figures, { note: bowler && `${bowler.overs} overs` }], ["Score", scoreText(state.total_runs, state.total_wickets)]), end: stakes(state, match) }}
    >
      <P.Balls tokens={tokens} toCome={overSlotsLeft(thisOverBalls(state), perOver)} size="card" />
    </P.Card>
  );
}

export const ThisOver = (p: Props<"thisOver">) => (p.variant === "strap" ? <ThisOverStrap {...p} /> : <ThisOverCard {...p} />);

function WinPredictorCard(p: Props<"winPredictor">) {
  const P = useParts();
  const { state, match } = p;
  const estimate = estimateOf(state, ballsPerOverOf(match));
  if (estimate?.kind === "projection") return <ProjectedScoreCard {...p} />;
  if (!estimate) return null;
  const { bat } = battingMarks(state);
  const chance = (side: MatchSide) => (side.no === bat.no ? estimate.battingPct : estimate.bowlingPct);
  return (
    <P.Card {...headOf(p)} label="Win predictor" side={null} title="Win predictor" sub="Estimate from the score, the balls and the wickets left" foot={{ facts: known(["Score", scoreText(state.total_runs, state.total_wickets)], ["Target", state.target_runs]), end: stakes(state, match) }}>
      <P.Versus {...facing(state, (side) => ({ value: `${chance(side)}%`, strong: chance(side) > 50 }))} />
    </P.Card>
  );
}

export const WinPredictor = (p: Props<"winPredictor">) => (p.variant === "strap" ? <WinPredictorStrap {...p} /> : <WinPredictorCard {...p} />);

function ProjectedScoreCard(p: Props<"projectedScore">) {
  const P = useParts();
  const { state, match } = p;
  const perOver = ballsPerOverOf(match);
  const totals = projectedTotals(state, perOver);
  const now = totals.find((t) => t.current);
  if (!now) return null;
  const { bat } = battingMarks(state);
  const range = estimateOf(state, perOver);
  const facts: FactItem[] = [
    ...known(["Likely", range?.kind === "projection" ? `${range.low} to ${range.high}` : null, { strong: true }]),
    ...totals.filter((t) => !t.current).map((t) => ({ label: `At ${t.label} an over`, value: t.total })),
  ];
  return (
    <P.Card
      {...headOf(p)}
      label="Projected score"
      side={bat.no}
      crest={bat}
      title="Projected score"
      sub={`Estimate at ${scoreText(state.total_runs, state.total_wickets)} after ${oversWords(state.total_balls, perOver)}`}
      figure={{ value: String(now.total), note: "at this rate" }}
      size="slim"
    >
      <P.Facts items={facts} layout="grid" side={bat.no} />
    </P.Card>
  );
}

export const ProjectedScore = (p: Props<"projectedScore">) => (p.variant === "strap" ? <ProjectedScoreStrap {...p} /> : <ProjectedScoreCard {...p} />);

const BREAK: Record<BreakKind, string> = { drinks: "Drinks", rain_delay: "Rain stopped play", timeout: "Timeout", innings_break: "Innings break", powerplay: "Powerplay" };

export function BreakStrap(p: Props<"breakStrap">) {
  const P = useParts();
  const { state, match, kind, layout } = p;
  if (kind === "powerplay" && !state.powerplay) return null;
  const own = wordsOf(p.strap);
  const over = kind === "innings_break" ? inningsBreakOf(state, match?.innings ?? []) : null;
  const side = over ? inningsMark(state, match, over.innings) : battingMarks(state).bat;
  const next = teamMarks(state)[side.no === 1 ? 1 : 0];
  const title = own.title ?? (kind === "rain_delay" && overlayPhaseOf(state) === "pre" ? "Rain delays the start" : BREAK[kind]);
  // What it comes to when play goes on.
  const then = over?.target ? toChase(state, match, next, over.target) : kind === "powerplay" ? [`Overs 1 to ${state.powerplay!.end_over}`] : stakes(state, match);
  if (p.variant === "strap") {
    const made = madeBy(state, match, side);
    const note = own.line ?? then?.[0];
    return (
      <P.Third label={title} layout={layout} side={side.no} tone="notice" crest={made && side} eyebrow={own.badge ?? (made && side.name)} title={title} figure={made && { value: made.score, note: made.overs && `${made.overs} overs` }}>
        {note && <P.Note text={note} />}
      </P.Third>
    );
  }
  return (
    <P.Card {...headOf(p)} label={title} side={null} title={title} sub={own.line} foot={then && { end: then }}>
      <P.Versus {...facing(state, (s) => scoreOfSide(state, match, s))} />
    </P.Card>
  );
}
