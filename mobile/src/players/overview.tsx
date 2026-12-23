import { ChartNoAxesColumn, Flag } from "lucide-react-native";
import { useMemo, useState } from "react";
import type { PlayerPage } from "@/data/player";
import { MatchCard } from "@/matches/match-card";
import { bpoOf } from "@/matches/match-words";
import { Crest } from "@/ui/avatar";
import { Figures } from "@/ui/figures";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Empty } from "@/ui/states";
import { formatBowlerOvers, hasBowled } from "~/lib/cricket";
import { cardDate, timeOfDay } from "~/lib/dates";
import { useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";
import { playerMilestones, type BestFigure, type Milestone } from "~/lib/milestones";
import { nearMarks, type Career, type Played } from "./figures";
import { Form } from "./form";
import { BestLine } from "./match-line";

const LIVE_SHOWN = 2;
const MILESTONES_SHOWN = 3;

interface OverviewProps { page: PlayerPage; records: readonly Played[]; career: Career; teamIds: ReadonlySet<string>; allTime: boolean; mine: boolean }

/** How they are doing: on now, in all, lately, at their best. */
export function Overview({ page, records, career, teamIds, allTime, mine }: OverviewProps) {
  const { user, live, next } = page;
  const f = career.figures;
  const byMatch = useMemo(() => new Map(records.map((r) => [r.match_id, r])), [records]);
  const best = useMemo(() => playerMilestones(career.batting, career.bowling), [career]);
  const of = ({ matchId, figure, detail }: BestFigure | Milestone) => ({ record: byMatch.get(matchId)!, teamIds, figure, detail: detail.replace(/[()]/g, "") });
  return (
    <>
      {live.slice(0, LIVE_SHOWN).map((m) => <OnNow key={m.id} match={m} userId={user.id} />)}
      {records.length > 0 ? (
        <>
          <Figures big rows={[["Matches", f.matches], ["Runs", f.runs], ["Wickets", f.wickets], ["Catches", f.catches]]} />
          <Form career={career} records={byMatch} teamIds={teamIds} />
          {best.bestBatting || best.bestBowling ? (
            <List>
              {best.bestBatting && <BestLine what="Best with the bat" {...of(best.bestBatting)} />}
              {best.bestBowling && <BestLine what="Best with the ball" {...of(best.bestBowling)} />}
            </List>
          ) : null}
        </>
      ) : (
        <Empty
          icon={ChartNoAxesColumn}
          title="No matches yet"
          note={`${mine ? "Your" : "Their"} runs, wickets and catches show here once an innings is over.`}
          action={mine ? "Start a match" : undefined}
          onAction={mine ? () => go("/matches/create") : undefined}
        />
      )}
      {allTime && next[0] ? <Next matches={next.slice(0, 1)} teamIds={teamIds} /> : null}
      <Milestones near={allTime ? nearMarks(f) : []} reached={best.milestones} lineOf={of} />
    </>
  );
}

/** A live match of one of their teams, and what they have done in the innings being played: no record has that yet. */
function OnNow({ match, userId }: { match: Match; userId: string }) {
  const { data } = useMatchDetailQuery(match.id, { liveScorecard: true });
  const now = data?.innings?.find((i) => !i.is_completed);
  const bat = now?.batting_performances?.find((b) => b.user_id === userId);
  const bowl = now?.bowling_performances?.find((b) => b.user_id === userId && hasBowled(b));
  return (
    <>
      <MatchCard match={match} />
      {bat || bowl ? (
        <Figures big title="In this innings" rows={[
          ...(bat ? [["Runs", `${bat.runs_scored}${bat.is_out ? "" : "*"}`], ["Balls", bat.balls_faced]] as const : []),
          ...(bowl ? [["Bowling", `${bowl.wickets_taken}/${bowl.runs_conceded}`], ["Overs", formatBowlerOvers(bowl, bpoOf(match))]] as const : []),
        ]} />
      ) : null}
    </>
  );
}

/** Their teams' next matches, the soonest first. */
export function Next({ matches, teamIds }: { matches: Match[]; teamIds: ReadonlySet<string> }) {
  return (
    <>
      <SectionTitle title={matches.length > 1 ? "Next matches" : "Next match"} />
      <List>
        {matches.map((m) => {
          const both = teamIds.has(m.team1?.id) && teamIds.has(m.team2?.id);
          const other = teamIds.has(m.team1?.id) ? m.team2 : m.team1;
          return (
            <Row
              key={m.id}
              title={both || !other ? `${m.team1?.name} v ${m.team2?.name}` : `v ${other.name}`}
              note={[m.scheduled_at && `${cardDate(m.scheduled_at)}, ${timeOfDay(m.scheduled_at)}`, m.venue].filter(Boolean).join(" · ")}
              lead={<Crest name={other?.name ?? "?"} short={other?.short_name} url={other?.logo_url} size={36} />}
              onPress={() => go(`/matches/${m.id}`)}
            />
          );
        })}
      </List>
    </>
  );
}

type LineOf = (m: Milestone) => Omit<Parameters<typeof BestLine>[0], "what">;

/** The round figures close by, then fifties, hundreds and hauls, the latest first. */
function Milestones({ near, reached, lineOf }: { near: string[]; reached: Milestone[]; lineOf: LineOf }) {
  const [all, setAll] = useState(false);
  if (near.length + reached.length === 0) return null;
  const more = !all && reached.length > MILESTONES_SHOWN;
  return (
    <>
      <SectionTitle title="Milestones" action={more ? `All ${reached.length}` : undefined} onAction={more ? () => setAll(true) : undefined} />
      <List>
        {near.map((text) => <Row key={text} icon={Flag} title={text} />)}
        {(all ? reached : reached.slice(0, MILESTONES_SHOWN)).map((m, i) => <BestLine key={i} what={m.label} {...lineOf(m)} />)}
      </List>
    </>
  );
}
