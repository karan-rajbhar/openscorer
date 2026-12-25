"use client";

/** The lower thirds: one thing about one player, a stand, the chase, or why play has stopped. */

import { formatPlayerRole } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import { ordinal } from "~/lib/stands";
import type { ActiveLowerThirdStrap } from "../../types";
import { useParts, type FactItem, type Forms, type ThirdProps } from "../parts";
import {
  ballsPerOverOf,
  ballsText,
  battingMarks,
  batterNow,
  bowlerNow,
  estimateOf,
  lastOutOf,
  nameForms,
  oversWords,
  overTokens,
  partnershipOf,
  personMark,
  projectedTotals,
  scoreText,
  strapText,
  useCrease,
  type MatchSide,
} from "../shared";
import type { ElementBaseProps } from "../types";
import { joined, known, recordOf, stakes, wordsOf, type Props } from "./words";

interface StrapProps extends Omit<ThirdProps, "eyebrow"> {
  strap: ActiveLowerThirdStrap | null;
  badge: string | null;
  /** What stands beside the badge. Where it is given, a line of the producer's own takes its place; else it stands in place of our facts. */
  above?: string | null;
}

/** A lower third in which the producer's own words win over ours. */
function Strap({ strap, badge, above, title, children, ...third }: StrapProps) {
  const P = useParts();
  const own = wordsOf(strap);
  return (
    <P.Third {...third} eyebrow={joined(own.badge ?? badge, above === undefined ? null : (own.line ?? above))} title={own.title ?? title}>
      {own.line && above === undefined ? <P.Note text={own.line} /> : children}
    </P.Third>
  );
}

/** "Captain", "All-rounder"; null for one who only plays. */
function roleOf(match: Match | null, id: string | null): string | null {
  const role = [match?.team1, match?.team2].flatMap((t) => t?.team_players ?? []).find((p) => p.user_id === id)?.role_in_team;
  return role && role !== "player" ? formatPlayerRole(role) : null;
}

interface PlayerProps extends ElementBaseProps, Pick<StrapProps, "strap" | "above" | "tone" | "figure"> {
  id: string | null;
  name: string;
  side: MatchSide;
  bowler?: boolean;
  badge?: string;
  /** Of this innings. */
  now: FactItem[];
  /** The tournament's figures too, not only where there are none of this innings. */
  more?: boolean;
}

function Player({ state, match, snapshots, layout, id, name, side, bowler = false, badge, above, now, more, ...third }: PlayerProps) {
  const P = useParts();
  const role = roleOf(match, id);
  const record = more || !now.length ? recordOf(snapshots?.series?.[id ?? ""], bowler) : null;
  const facts = [
    { label: record && "This innings", items: now },
    { label: "This tournament", items: record ? [record.main, ...record.facts] : [] },
  ].filter((f) => f.items.length);
  return (
    <Strap
      {...third}
      label={`${name}, ${bowler ? "bowling" : "batting"}`}
      layout={layout}
      side={side.no}
      person={personMark(match, id, name, side.no)}
      crest={side}
      badge={badge ?? joined(side.name, role)}
      above={above}
      title={nameForms(name)}
    >
      {facts.length ? facts.map((f) => <P.Facts key={f.label} {...f} side={side.no} />) : badge && role && <P.Note text={role} />}
    </Strap>
  );
}

export function BatterLowerThird({ slot, variant, ...p }: Props<"batterLowerThird">) {
  const { bat } = battingMarks(p.state);
  if (slot === "last_out") {
    const out = lastOutOf(p.state);
    const fell = p.state.last_wicket!;
    return (
      out && (
        <Player
          {...p}
          id={out.id}
          name={out.name}
          side={bat}
          tone="wicket"
          badge="Last wicket"
          figure={{ value: String(out.runs), note: ballsText(out.balls) }}
          now={known(["How out", out.how, { strong: true }], ["Score", scoreText(fell.score, fell.wicket_number), { note: `${out.overs} overs` }], ["Strike rate", out.strikeRate])}
        />
      )
    );
  }
  const b = batterNow(p.state, slot);
  if (!b) return null;
  // Nothing faced and nothing made: no figure yet.
  const began = b.balls > 0 || b.runs > 0;
  return (
    <Player
      {...p}
      id={b.id}
      name={b.name}
      side={bat}
      figure={began ? { value: String(b.runs), note: ballsText(b.balls) } : null}
      now={began ? known(["Fours", b.fours], ["Sixes", b.sixes], ["Strike rate", b.strikeRate]) : []}
      more={variant === "figures"}
    />
  );
}

export function BowlerLowerThird({ variant, ...p }: Props<"bowlerLowerThird">) {
  const b = bowlerNow(p.state, ballsPerOverOf(p.match));
  if (!b) return null;
  const { bowl } = battingMarks(p.state);
  return (
    <Player
      {...p}
      id={b.id}
      name={b.name}
      side={bowl}
      bowler
      figure={b.balls > 0 ? { value: b.figures, note: `${b.overs} overs` } : null}
      now={b.balls > 0 ? known(["Economy", b.economy], ["Maidens", b.maidens || null]) : []}
      more={variant === "figures"}
    />
  );
}

export function NewBatter(p: Props<"newBatter">) {
  const { state } = p;
  const b = batterNow(state, "striker");
  const name = p.strap.title || b?.name;
  if (!name) return null;
  // The one who came in may stand at the other end by now.
  const id = [state.striker_id, state.non_striker_id][[state.striker_name, state.non_striker_name].indexOf(name)] ?? null;
  return <Player {...p} id={id} name={name} side={battingMarks(state).bat} badge="New batter" above={`In at ${scoreText(state.total_runs, state.total_wickets)}`} now={[]} />;
}

export function NewBowler(p: Props<"newBowler">) {
  const { state } = p;
  const b = bowlerNow(state, ballsPerOverOf(p.match));
  const name = p.strap.title || b?.name;
  if (!name) return null;
  const back = name === b?.name && b.balls > 0 && !wordsOf(p.strap).line;
  return <Player {...p} id={name === b?.name ? b.id : null} name={name} side={battingMarks(state).bowl} bowler badge="Bowling change" above={null} figure={back ? { value: b.figures, note: `${b.overs} overs` } : null} now={[]} />;
}

/** "Iyer and Carter". */
const both = (names: readonly string[]): string[] => [0, 1, 2].map((n) => names.map((name) => nameForms(name)[n] ?? nameForms(name).at(-1)).join(" and "));

/** The stand now: who, for which wicket, and what each made of it, where the innings knows it (it may be some balls behind the live row). */
export function useStand(state: ElementBaseProps["state"], match: Match | null) {
  const crease = useCrease(state, match);
  const now = partnershipOf(state, match?.innings, ballsPerOverOf(match));
  if (!now || !crease[0] || !crease[1]) return null;
  const parts = crease.map((b) => now.batters.find((x) => x.id === b!.id) ?? now.batters[0]);
  const fresh = now.split && parts[0]!.balls! + parts[1]!.balls! >= now.balls;
  const { no } = battingMarks(state).bat;
  const share = (i: 0 | 1) => ({ label: nameForms(crease[i]!.name).at(-1)!, value: `${parts[i]!.runs} (${parts[i]!.balls})`, side: no });
  const made = fresh ? parts[0]!.runs! + parts[1]!.runs! : 0;
  return {
    ...now,
    began: now.balls > 0 || now.runs > 0,
    people: crease.map((b) => personMark(match, b!.id, b!.name, no)),
    title: both(crease.map((b) => b!.name)),
    wicket: `${ordinal((state.total_wickets ?? 0) + 1)} wicket partnership`,
    share: made ? { part: (100 * parts[0]!.runs!) / made, left: share(0), right: share(1) } : null,
  };
}

export function PartnershipStrap({ state, match, layout, strap }: Props<"partnership">) {
  const P = useParts();
  const stand = useStand(state, match);
  if (!stand) return null;
  const { bat } = battingMarks(state);
  const own = wordsOf(strap).line;
  return (
    <Strap label="Partnership" layout={layout} side={bat.no} crest={bat} strap={strap} badge={stand.wicket} above={null} title={stand.title} figure={stand.began && !own ? { value: String(stand.runs), note: ballsText(stand.balls) } : null}>
      {stand.share && <P.Share {...stand.share} />}
    </Strap>
  );
}

export function Chase({ state, match, layout, strap }: Props<"chase">) {
  const P = useParts();
  const need = state.target_runs ? stakes(state, match) : null;
  if (!need) return null;
  const { bat } = battingMarks(state);
  return (
    <Strap
      label="The chase"
      layout={layout}
      side={bat.no}
      crest={bat}
      strap={strap}
      badge={bat.name}
      title={need}
      figure={{ value: scoreText(state.total_runs, state.total_wickets), note: oversWords(state.total_balls, ballsPerOverOf(match)) }}
    >
      <P.Facts side={bat.no} items={known(["Target", state.target_runs, { strong: true }], ["Run rate", state.total_balls ? state.current_run_rate?.toFixed(2) : null], ["Needed", state.required_run_rate?.toFixed(2), { note: "an over" }])} />
    </Strap>
  );
}

export function ThisOverStrap({ state, match, layout, strap }: Props<"thisOver">) {
  const P = useParts();
  const { bat, bowl } = battingMarks(state);
  const runs = state.this_over_runs ?? 0;
  // The live row forgets an over as it ends: the strap brings its balls.
  const tokens = strap?.detail?.split(" ").filter(Boolean) ?? overTokens(state);
  if (!tokens.length && !strap?.title) return null;
  return (
    <Strap
      label="This over"
      layout={layout}
      side={bowl.no}
      crest={bat}
      strap={strap && { ...strap, detail: undefined }}
      badge="This over"
      above={state.current_bowler_name}
      title={`${runs} ${runs === 1 ? "run" : "runs"}`}
      figure={{ value: scoreText(state.total_runs, state.total_wickets), note: oversWords(state.total_balls, ballsPerOverOf(match)) }}
    >
      {tokens.length > 0 && <P.Balls tokens={tokens} />}
    </Strap>
  );
}

export function WinPredictorStrap(p: Props<"winPredictor">) {
  const P = useParts();
  const { state, match, layout, strap } = p;
  const estimate = estimateOf(state, ballsPerOverOf(match));
  if (estimate?.kind === "projection") return <ProjectedScoreStrap {...p} />;
  if (!estimate) return null;
  const { bat, bowl } = battingMarks(state);
  const side = (team: MatchSide, pct: number) => ({ label: team.code, value: `${pct}%`, side: team.no });
  return (
    <Strap label="Win predictor" layout={layout} side={null} strap={strap} badge="Estimate" above={null} title="Win predictor">
      <P.Share part={estimate.battingPct} left={side(bat, estimate.battingPct)} right={side(bowl, estimate.bowlingPct)} />
    </Strap>
  );
}

export function ProjectedScoreStrap({ state, match, layout, strap }: Props<"projectedScore">) {
  const P = useParts();
  const totals = projectedTotals(state, ballsPerOverOf(match));
  const now = totals.find((t) => t.current);
  if (!now) return null;
  const { bat } = battingMarks(state);
  return (
    <Strap label="Projected score" layout={layout} side={bat.no} crest={bat} strap={strap} badge="Estimate" above={bat.name} title="Projected score" figure={{ value: String(now.total), note: "at this rate" }}>
      <P.Facts side={bat.no} items={totals.filter((t) => !t.current).map((t) => ({ label: `At ${t.label} an over`, value: t.total }))} />
    </Strap>
  );
}

/** A long text is no title: its first sentence is, or what it is called. */
function titled(badge: string | null, title: string, rest: string | null): { eyebrow: string | null; title: Forms; note: string | null } {
  if (title.length <= 48) return { eyebrow: badge, title, note: rest };
  const [, first, more] = /^(.{1,47}?)[.!?] (.+)$/.exec(title) ?? [];
  if (first) return { eyebrow: badge, title: first, note: joined(more, rest) };
  return { eyebrow: null, title: badge ?? "Notice", note: joined(title, rest) };
}

export function Message({ state, match, layout, strap }: Props<"message">) {
  const P = useParts();
  const text = strapText(strap, state, ballsPerOverOf(match));
  if (!text?.title) return null;
  const badge = text.badge || null;
  const rest = joined(text.subtitle, text.detail);
  if (strap.form === "single" || strap.form === "baseline") {
    return <P.Line label="Notice" badge={badge} text={[joined(text.title, rest)!, text.title]} place={strap.form === "single" ? "bar" : "third"} layout={layout} />;
  }
  const { note, ...head } = titled(badge, text.title, rest);
  return (
    <P.Third label="Notice" layout={layout} side={null} tone="notice" {...head}>
      {note && <P.Note text={note} />}
    </P.Third>
  );
}
