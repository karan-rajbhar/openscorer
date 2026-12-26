"use client";

/** The graphics of the match: who plays, the toss, one player, how it stands and where it is going, why play has stopped and how it ended. */

import { goingOn } from "~/lib/cricket";
import { tossWinnerName } from "~/lib/overlay/card-data";
import type { Match } from "~/lib/match-types";
import { ordinal } from "~/lib/stands";
import { usePlayerProfile } from "../../overlay-data";
import type { LiveMatchState } from "../../types";
import { useParts, type VersusHalf } from "../parts";
import {
  ballsPerOverOf, ballsText, battingMarks, bowlerFigures, bowlerNow, economyText, endOf, estimateOf, madeBy, mainInnings, nameForms, overlayPhaseOf, overSlotsLeft, oversSaid, oversWords, overTokens,
  personMark, playerInSlot, playerTeamOf, playingXi, projectedTotals, scoreText, strikeRateText, superOverOf, teamForms, teamMarks, thisOverBalls, winnerMark, withCodes, type MatchSide,
} from "../shared";
import type { BreakKind } from "../types";
import { Halves, starsOf } from "./innings";
import { Strap } from "./thirds";
import { breakOf, careerFigures, footOf, headOf, joined, known, recordOf, scoreNow, stakes, wordsOf, type Props } from "./words";

/** Both sides facing each other, with what there is to say of each. */
function facing(state: LiveMatchState, say: (side: MatchSide) => Omit<VersusHalf, "team">): { left: VersusHalf; right: VersusHalf } {
  const [left, right] = teamMarks(state);
  return { left: { team: left, ...say(left) }, right: { team: right, ...say(right) } };
}

/** What a side made, in how many overs, and in a super over. */
function scoreOfSide(state: LiveMatchState, match: Match | null, side: MatchSide): Omit<VersusHalf, "team"> {
  const made = madeBy(state, match, side);
  const extra = superOverOf(state, match, side.no);
  return { value: made?.score, note: joined(made?.overs && oversSaid(made.overs), extra && `Super over ${extra}`) };
}

const ROLE: Partial<Record<string, string>> = { captain: "c", vice_captain: "vc", wicket_keeper: "wk" };

export function PlayingXi(p: Props<"playingXi">) {
  const P = useParts();
  const { state, match } = p;
  const sides = teamMarks(state).flatMap((side) => {
    const all = playingXi(match?.[`team${side.no}`]?.team_players);
    const people = all.flatMap((t) => (t.user?.full_name ? [{ id: t.user_id, name: nameForms(t.user.full_name), mark: ROLE[t.role_in_team ?? ""], photo: t.user.avatar_url }] : []));
    return people.length && (!p.side || p.side === side.no) ? [{ side, people, eleven: all.length === 11 }] : [];
  });
  const [one, two] = sides;
  if (!one) return null;
  const name = sides.every((s) => s.eleven) ? "Playing XI" : "Line-up";
  const list = ({ side, people }: typeof one, columns: 1 | 2) => <P.People label={`${side.name}, ${name}`} side={side.no} photos columns={columns} people={people} />;
  if (!two) {
    return (
      <P.Card {...headOf(p)} label={`${one.side.name}, ${name}`} side={one.side.no} crest={one.side} title={teamForms(one.side.name, one.side.code)} sub={name}>
        {list(one, 2)}
      </P.Card>
    );
  }
  return (
    <P.Card {...headOf(p)} label={name} side={null} title={name} size="wide">
      <Halves>
        {sides.map((s) => (
          <div key={s.side.no}>
            <P.Banner side={s.side.no} crest={s.side} text={teamForms(s.side.name, s.side.code)} />
            {list(s, s.people.length > 11 ? 2 : 1)}
          </div>
        ))}
      </Halves>
    </P.Card>
  );
}

export function Toss(p: Props<"toss">) {
  const P = useParts();
  const { state, match } = p;
  if (!tossWinnerName(state, match) || !state.toss_decision) return null;
  const won = teamMarks(state)[state.toss_winner_team_id === match?.team1_id ? 0 : 1];
  const bats = (side: MatchSide) => (side.no === won.no) === (state.toss_decision !== "bowl");
  const umpires = [state.umpire1_name, state.umpire2_name].filter(Boolean).join(" and ");
  return (
    <P.Card {...headOf(p)} label="Toss" side={won.no} title={withCodes(state, `${won.name} won the toss`)} sub={state.venue} foot={footOf(known(["Umpires", umpires]))}>
      <P.Versus {...facing(state, (side) => ({ value: bats(side) ? "Batting first" : "Bowling first", strong: side.no === won.no }))} />
    </P.Card>
  );
}

export function Result({ innings, ...p }: Props<"result">) {
  const P = useParts();
  const { state, match } = p;
  if (overlayPhaseOf(state) !== "done") return null;
  const { result, why } = endOf(state);
  const won = winnerMark(state)?.no ?? null;
  return (
    <P.Card {...headOf(p)} label="Result" side={won} title={result} sub={why ?? (match && goingOn(match)) ?? state.venue} stars={starsOf(state, match, innings)}>
      <P.Versus {...facing(state, (side) => ({ ...scoreOfSide(state, match, side), strong: side.no === won }))} />
    </P.Card>
  );
}

export function PlayerOfTheMatch({ innings, ...p }: Props<"playerOfTheMatch">) {
  const P = useParts();
  const { state, match } = p;
  const best = match?.player_of_the_match;
  if (!best) return null;
  const all = mainInnings(state, innings);
  const bat = all.flatMap((i) => i.batting_performances ?? []).filter((b) => b.user_id === best.id);
  const bowl = all.flatMap((i) => i.bowling_performances ?? []).filter((b) => b.user_id === best.id);
  const sum = <T,>(rows: T[], of: (row: T) => number) => rows.reduce((n, row) => n + of(row), 0);
  const [runs, faced, wickets, bowled] = [sum(bat, (b) => b.runs_scored), sum(bat, (b) => b.balls_faced), sum(bowl, (b) => b.wickets_taken), sum(bowl, (b) => b.balls_bowled)];
  const perOver = ballsPerOverOf(match);
  // Both innings of a Test: "104 & 56*".
  const batting = { value: bat.map((b) => `${b.runs_scored}${b.is_out ? "" : "*"}`).join(" & "), note: ballsText(faced) };
  const bowling = { value: bowl.map((b) => bowlerFigures(b.wickets_taken, b.runs_conceded)).join(" & "), note: oversWords(bowled, perOver) };
  // A wicket counts as twenty runs. One who did neither has the award for something else.
  const batter = runs >= wickets * 20;
  const facts = batter
    ? known(["Fours", sum(bat, (b) => b.fours) || null], ["Sixes", sum(bat, (b) => b.sixes) || null], ["Strike rate", strikeRateText(runs, faced)], ["Bowling", wickets ? bowling.value : null, bowling])
    : known(["Economy", economyText(sum(bowl, (b) => b.runs_conceded), bowled, perOver)], ["Maidens", sum(bowl, (b) => b.maidens ?? 0) || null], ["Batting", runs ? batting.value : null, batting]);
  const side = teamMarks(state).find((t) => t.no === playerTeamOf(match, best.id));
  return (
    <P.Hero
      {...headOf(p)}
      label="Player of the match"
      person={personMark(match, best.id, best.full_name)}
      side={side?.no ?? null}
      crest={side}
      title={nameForms(best.full_name)}
      sub="Player of the match"
      figure={!batter ? bowling : runs ? batting : null}
      facts={runs || wickets ? facts : []}
    />
  );
}

export function PlayerProfile(p: Props<"playerProfile">) {
  const P = useParts();
  const { state, match, snapshots } = p;
  const career = p.mode === "career";
  const who = playerInSlot(state, p.slot);
  const read = usePlayerProfile(state, career && !p.profile ? who.id : null, true);
  const profile = p.profile ?? read.profile;
  const figures = career ? careerFigures(profile.career) : snapshots?.series?.[who.id ?? ""];
  // One who bowls now may have made their name with the bat.
  const record = recordOf(figures, who.bowler) ?? recordOf(figures, !who.bowler);
  if (!who.name || !record) return null;
  const side = battingMarks(state)[who.bowler ? "bowl" : "bat"];
  const person = personMark(match, who.id, who.name, side.no);
  const over = career ? "Career" : "This tournament";
  return (
    <P.Hero
      {...headOf(p)}
      label={`${who.name}, ${over.toLowerCase()}`}
      person={{ ...person, photo: profile.avatarUrl ?? person.photo }}
      side={side.no}
      crest={side}
      title={nameForms(who.name)}
      sub={over}
      figure={{ value: String(record.main.value), note: record.main.label.toLowerCase() }}
      facts={record.facts}
    />
  );
}

export function ThisOver(p: Props<"thisOver">) {
  const P = useParts();
  const { state, match, strap } = p;
  const perOver = ballsPerOverOf(match);
  const { bat, bowl } = battingMarks(state);
  const runs = state.this_over_runs ?? 0;
  const word = runs === 1 ? "run" : "runs";
  if (p.variant === "strap") {
    // The live row forgets an over as it ends: the strap brings its balls.
    const tokens = strap?.detail?.split(" ").filter(Boolean) ?? overTokens(state);
    if (!tokens.length && !strap?.title) return null;
    return (
      <Strap
        label="This over"
        layout={p.layout}
        side={bat.no}
        crest={bat}
        strap={strap && { ...strap, detail: undefined }}
        badge="This over"
        above={state.current_bowler_name}
        title={`${runs} ${word}`}
        figure={scoreNow(state, match)}
      >
        {tokens.length > 0 && <P.Balls tokens={tokens} />}
      </Strap>
    );
  }
  const tokens = overTokens(state);
  const bowler = bowlerNow(state, perOver);
  if (!tokens.length) return null;
  return (
    <P.Card
      {...headOf(p)}
      label="This over"
      side={bowl.no}
      crest={bowl}
      title={bowler ? nameForms(bowler.name) : "This over"}
      sub={`${ordinal((state.current_over ?? 0) + 1)} over`}
      figure={{ value: String(runs), note: word }}
      size="slim"
      foot={footOf(known(["Bowling", bowler?.figures, { note: bowler && oversWords(bowler.balls, perOver) }], ["Score", scoreNow(state, match)?.value]), stakes(state, match, true))}
    >
      <P.Balls tokens={tokens} toCome={overSlotsLeft(thisOverBalls(state), perOver)} size="card" />
    </P.Card>
  );
}

export function WinPredictor(p: Props<"winPredictor">) {
  const P = useParts();
  const { state, match } = p;
  const estimate = estimateOf(state, ballsPerOverOf(match));
  if (estimate?.kind === "projection") return <ProjectedScore {...p} />;
  if (!estimate) return null;
  const { bat, bowl } = battingMarks(state);
  const chance = (side: MatchSide) => (side.no === bat.no ? estimate.battingPct : estimate.bowlingPct);
  if (p.variant === "strap") {
    const part = (side: MatchSide) => ({ label: side.code, value: `${chance(side)}%`, side: side.no });
    return (
      <Strap label="Win predictor" layout={p.layout} side={null} strap={p.strap} badge="Estimate" above={null} title="Win predictor">
        <P.Share part={estimate.battingPct} left={part(bat)} right={part(bowl)} />
      </Strap>
    );
  }
  return (
    <P.Card
      {...headOf(p)}
      label="Win predictor"
      side={null}
      title="Win predictor"
      sub="Estimate from the score, the balls and the wickets left"
      foot={footOf(known(["Score", scoreNow(state, match)?.value], ["Target", state.target_runs]), stakes(state, match, true))}
    >
      <P.Versus {...facing(state, (side) => ({ value: `${chance(side)}%`, strong: chance(side) > 50 }))} />
    </P.Card>
  );
}

export function ProjectedScore(p: Props<"projectedScore">) {
  const P = useParts();
  const { state, match } = p;
  const perOver = ballsPerOverOf(match);
  const totals = projectedTotals(state, perOver);
  const now = totals.find((t) => t.current);
  if (!now) return null;
  const { bat } = battingMarks(state);
  const said = { label: "Projected score", side: bat.no, crest: bat, title: "Projected score", figure: { value: String(now.total), note: "at this rate" } };
  const items = totals.filter((t) => !t.current).map((t) => ({ label: `At ${t.label} an over`, value: t.total }));
  if (p.variant === "strap") {
    return (
      <Strap {...said} layout={p.layout} strap={p.strap} badge="Estimate" above={bat.name}>
        <P.Facts side={bat.no} items={items} />
      </Strap>
    );
  }
  return (
    <P.Card
      {...headOf(p)}
      {...said}
      sub={`Estimate after ${oversWords(state.total_balls, perOver)}`}
      size="slim"
      foot={footOf(known(["Score", scoreText(state.total_runs, state.total_wickets)], ["Run rate", now.rate.toFixed(2)]))}
    >
      <P.Facts items={items} layout="grid" side={bat.no} />
    </P.Card>
  );
}

const BREAK: Record<BreakKind, string> = { drinks: "Drinks", rain_delay: "Rain stopped play", timeout: "Timeout", innings_break: "Innings break", powerplay: "Powerplay" };

export function BreakStrap(p: Props<"breakStrap">) {
  const P = useParts();
  const { state, match, kind } = p;
  if (kind === "powerplay" && !state.powerplay) return null;
  const phase = overlayPhaseOf(state);
  const over = kind === "innings_break" || phase === "break" ? breakOf(state, match, match?.innings ?? []) : null;
  // What it comes to when play goes on.
  const then = kind === "powerplay" ? [`Overs 1 to ${state.powerplay!.end_over}`] : over ? over.need : stakes(state, match, p.variant === "card");
  const own = wordsOf(p.strap);
  const title = own.title ?? (kind === "rain_delay" && phase === "pre" ? "Rain delays the start" : BREAK[kind]);
  if (p.variant === "card") {
    return (
      <P.Card {...headOf(p)} label={title} side={null} title={title} sub={own.line} foot={footOf([], then)}>
        <P.Versus {...facing(state, (side) => scoreOfSide(state, match, side))} />
      </P.Card>
    );
  }
  const side = over?.side ?? battingMarks(state).bat;
  const made = over ? { value: scoreText(over.innings.total_runs, over.innings.total_wickets), note: oversWords(over.innings.total_balls, ballsPerOverOf(match)) } : scoreNow(state, match);
  const note = own.line ?? then?.[0];
  return (
    <P.Third label={title} layout={p.layout} side={made && side.no} tone="notice" crest={made && side} eyebrow={own.badge ?? (made && side.name)} title={title} figure={made}>
      {note && <P.Note text={note} />}
    </P.Third>
  );
}
