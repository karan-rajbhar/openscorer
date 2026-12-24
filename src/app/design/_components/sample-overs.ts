import type { ChartSide } from "~/components/matches/match-chart-card";
import { storiesOf } from "~/lib/ball-feed";
import { buildOverTable } from "~/lib/match-charts";
import type { BallEvent, Innings, UserRef } from "~/lib/match-types";
import { MATCH, SIDES } from "../scoring/sample-scoring";

/*
 * The sample match ball by ball, for the charts and what they tell of an
 * over: 168/6, and 142/4 after 16.3. An over as a scorer writes it: "." no
 * run, "wd" a wide, "W" out.
 */
const OVERS: Record<string, readonly string[]> = {
  riv: [
    ". 1 . 4 . 1",
    "1 . 4 1 . 2",
    ". W 1 4 . 2",
    "4 1 . 6 1 .",
    "1 1 wd 4 . 1 .",
    "2 . W . 4 2",
    "1 4 1 1 . 2",
    ". . . . . .",
    "1 W . 4 1 2",
    "6 4 . 1 6 2",
    "1 1 4 . 1 1",
    "1 4 W . 2 1",
    "1 1 1 4 . 1",
    "4 . 1 1 2 1",
    "1 W . 1 6 .",
    ". 1 1 . 2 1",
    "4 1 . 1 1 2",
    "6 . W 4 . 1",
    "1 4 . 2 1 1",
    "1 . 2 4 . 1",
  ],
  hil: [
    "4 . 1 . 2 1",
    "1 . 4 . 1 1",
    "4 4 . 1 2 1",
    ". 1 W 4 1 1",
    "1 . 1 . 4 .",
    "6 1 . 4 . 1",
    "1 W . 4 2 1",
    "1 4 . 1 1 2",
    ". 1 . 4 . 1",
    "2 . W 1 4 .",
    "4 1 1 . 1 2",
    "1 wd 4 . 1 2 .",
    "1 1 . 4 1 1",
    "4 W 1 . 2 2",
    "1 . 1 4 . 1",
    ". 6 1 . 1 1",
    "4 1 4",
  ],
};

const squadOf = (id: string) =>
  SIDES.find((s) => s.id === id)!.players.map((p) => p.user as UserRef);

function ballsOf({ id, team_id }: Innings): BallEvent[] {
  const batting = squadOf(team_id);
  const fielding = squadOf(team_id === "riv" ? "hil" : "riv");
  let [striker, other, next] = [0, 1, 2];
  return OVERS[team_id]!.flatMap((over, o) => {
    const bowler = fielding[6 + (o % 5)]!;
    let legal = 0;
    const balls = over.split(" ").map((mark, i) => {
      const [out, wide, runs] = [mark === "W", mark === "wd", +mark || 0];
      const batsman = batting[striker]!;
      const fielder = out ? fielding[o % 6]! : null;
      if (out) striker = next++;
      if (runs % 2) [striker, other] = [other, striker];
      return {
        id: `${id}-${o}-${i}`,
        innings_id: id,
        seq: o * 10 + i,
        over_number: o,
        ball_number: wide ? legal + 1 : ++legal,
        batsman_id: batsman.id,
        batsman,
        bowler_id: bowler.id,
        bowler,
        runs_scored: runs,
        extras: wide ? 1 : 0,
        extra_type: wide ? "wide" : null,
        is_wicket: out,
        dismissal_type: out ? "caught" : null,
        dismissed_player_id: out ? batsman.id : null,
        dismissed_player: out ? batsman : null,
        fielder_id: fielder?.id ?? null,
        fielder,
      } as BallEvent;
    });
    [striker, other] = [other, striker];
    return balls;
  });
}

export const RUNS = {
  match: MATCH,
  sides: MATCH.innings!.map((inn, i): ChartSide => {
    const team = inn.team_id === MATCH.team1_id ? MATCH.team1 : MATCH.team2;
    const balls = ballsOf(inn);
    return {
      key: inn.id,
      name: team.name,
      label: team.short_name!,
      score: `${inn.total_runs}/${inn.total_wickets}`,
      series: i === 0 ? 1 : 2,
      table: buildOverTable(balls, inn),
      stories: storiesOf(MATCH, inn, balls),
    };
  }),
  log: { isLoading: false, isError: false, refetch: () => null },
};
