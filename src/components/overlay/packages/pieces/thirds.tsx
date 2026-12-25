"use client";

/** The lower thirds: one thing about one player, the chase, or the producer's own words. */

import { formatPlayerRole } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import type { ActiveLowerThirdStrap } from "../../types";
import { useParts, type FactItem, type Forms, type ThirdProps } from "../parts";
import { ballsPerOverOf, ballsText, battingMarks, batterNow, bowlerNow, lastOutOf, nameForms, oversSaid, oversWords, personMark, scoreText, strapText, type MatchSide } from "../shared";
import type { ElementBaseProps } from "../types";
import { joined, known, recordOf, scoreNow, stakes, wordsOf, type Props } from "./words";

interface StrapProps extends Omit<ThirdProps, "eyebrow"> {
  strap: ActiveLowerThirdStrap | null;
  badge: string | null;
  /** What stands beside the badge. Where it is given, a line of the producer's own takes its place; else it stands in place of our facts. */
  above?: string | null;
}

/** A lower third in which the producer's own words win over ours. */
export function Strap({ strap, badge, above, title, children, ...third }: StrapProps) {
  const P = useParts();
  const own = wordsOf(strap);
  // The name of who comes in stands on the strap: it has its shorter forms.
  const ours = !own.title || [title].flat()[0] === own.title;
  return (
    <P.Third {...third} eyebrow={joined(own.badge ?? badge, above === undefined ? null : (own.line ?? above))} title={ours ? title : own.title!}>
      {own.line && above === undefined ? <P.Note text={own.line} /> : children}
    </P.Third>
  );
}

/** "Captain", "All-Rounder"; null for one who only plays. */
function roleOf(match: Match | null, id: string | null): string | null {
  const role = [match?.team1, match?.team2].flatMap((t) => t?.team_players ?? []).find((p) => p.user_id === id)?.role_in_team;
  return role && role !== "player" ? formatPlayerRole(role) : null;
}

interface PlayerProps extends Pick<StrapProps, "strap" | "above" | "tone" | "figure"> {
  of: ElementBaseProps;
  id: string | null;
  name: string;
  side: MatchSide;
  bowler?: boolean;
  badge?: string;
  /** Of this innings. */
  now?: FactItem[];
  /** The tournament's figures too, not only where there are none of this innings. */
  more?: boolean;
}

function Player({ of: { match, snapshots, layout }, id, name, side, bowler = false, badge, now = [], more, ...third }: PlayerProps) {
  const P = useParts();
  const role = roleOf(match, id);
  const record = more || !now.length ? recordOf(snapshots?.series?.[id ?? ""], bowler) : null;
  const rows = [
    { label: record && "This innings", items: now },
    { label: "This tournament", items: record ? [record.main, ...record.facts] : [] },
  ].filter((r) => r.items.length);
  return (
    <Strap
      {...third}
      label={`${name}, ${bowler ? "bowling" : "batting"}`}
      layout={layout}
      side={side.no}
      person={personMark(match, id, name, side.no)}
      crest={side}
      badge={badge ?? joined(side.name, role)}
      title={nameForms(name)}
    >
      {rows.length ? rows.map((r) => <P.Facts key={r.label} {...r} side={side.no} />) : badge && role && <P.Note text={role} />}
    </Strap>
  );
}

export function BatterLowerThird(p: Props<"batterLowerThird">) {
  const { state, slot, strap } = p;
  const { bat } = battingMarks(state);
  if (slot === "last_out") {
    const out = lastOutOf(state);
    if (!out) return null;
    const { score, wicket_number } = state.last_wicket!;
    const now = known(["How out", out.how, { strong: true }], ["Score", scoreText(score, wicket_number), { note: oversSaid(out.overs) }], ["Strike rate", out.strikeRate]);
    return <Player of={p} strap={strap} id={out.id} name={out.name} side={bat} tone="wicket" badge="Last wicket" figure={{ value: String(out.runs), note: ballsText(out.balls) }} now={now} />;
  }
  const b = batterNow(state, slot);
  if (!b) return null;
  // Nothing faced and nothing made: no figure yet.
  const began = b.balls > 0 || b.runs > 0;
  const now = began ? known(["Fours", b.fours], ["Sixes", b.sixes], ["Strike rate", b.strikeRate]) : [];
  return <Player of={p} strap={strap} id={b.id} name={b.name} side={bat} figure={began ? { value: String(b.runs), note: ballsText(b.balls) } : null} now={now} more={p.variant === "figures"} />;
}

/** Their figures in this innings; null before the first ball. */
const bowled = (b: ReturnType<typeof bowlerNow>, match: Match | null) => (b && b.balls > 0 ? { value: b.figures, note: oversWords(b.balls, ballsPerOverOf(match)) } : null);

export function BowlerLowerThird(p: Props<"bowlerLowerThird">) {
  const b = bowlerNow(p.state, ballsPerOverOf(p.match));
  if (!b) return null;
  const now = b.balls > 0 ? known(["Economy", b.economy], ["Maidens", b.maidens || null]) : [];
  return <Player of={p} strap={p.strap} id={b.id} name={b.name} side={battingMarks(p.state).bowl} bowler figure={bowled(b, p.match)} now={now} more={p.variant === "figures"} />;
}

export function NewBatter(p: Props<"newBatter">) {
  const { state, strap } = p;
  const name = strap.title || state.striker_name;
  if (!name) return null;
  // The one who came in may stand at the other end by now.
  const id = name === state.striker_name ? state.striker_id : name === state.non_striker_name ? state.non_striker_id : null;
  return <Player of={p} strap={strap} id={id ?? null} name={name} side={battingMarks(state).bat} badge="New batter" above={state.total_wickets ? `In at ${scoreText(state.total_runs, state.total_wickets)}` : null} />;
}

export function NewBowler(p: Props<"newBowler">) {
  const { state, strap } = p;
  const b = bowlerNow(state, ballsPerOverOf(p.match));
  const name = strap.title || b?.name;
  if (!name) return null;
  const now = name === b?.name ? b : null;
  return <Player of={p} strap={strap} id={now?.id ?? null} name={name} side={battingMarks(state).bowl} bowler badge="Bowling change" above={null} figure={bowled(now, p.match)} />;
}

export function Chase({ state, match, layout, strap }: Props<"chase">) {
  const P = useParts();
  const need = state.target_runs ? stakes(state, match) : null;
  if (!need) return null;
  const { bat } = battingMarks(state);
  return (
    <Strap label="The chase" layout={layout} side={bat.no} crest={bat} strap={strap} badge={bat.name} title={need} figure={scoreNow(state, match)}>
      <P.Facts
        side={bat.no}
        items={known(["Target", state.target_runs, { strong: true }], ["Run rate", state.total_balls ? state.current_run_rate?.toFixed(2) : null], ["Needed", state.required_run_rate?.toFixed(2), { note: "an over" }])}
      />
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
