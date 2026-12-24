import { clubStatsRows } from "~/lib/club-stats-export";
import type { ClubStatsExport } from "~/lib/firebase/club-stats-data";
import { applyPlayerMatch, emptyAcc } from "~/lib/firebase/stats.mjs";
import { leaderboardFromPlayers, type LeaderboardPlayer } from "~/lib/leaderboard";

export interface SeasonOptions {
  club?: Partial<ClubStatsExport["club"]>;
  players?: number;
  matches?: number;
  /** The others are "Player 7". */
  names?: readonly string[];
  /** Another number is another season. */
  dice?: number;
}

/** What a player did in one match. Some bat, some bowl, some do both; one in nine only ever fields. */
function playedBy(i: number, roll: () => number) {
  const upTo = (n: number) => Math.floor(roll() * (n + 1));
  const once = (chance: number) => (roll() < chance ? 1 : 0);
  const runs = Math.floor(roll() ** 3 * 125);
  const balls = 6 * (1 + upTo(3));
  const batting = { runs_scored: runs, balls_faced: Math.max(1, Math.round(runs * (0.6 + roll()))), fours: upTo(Math.floor(runs / 8)), sixes: upTo(Math.floor(runs / 18)), is_out: once(0.8) === 1 };
  const bowling = { wickets_taken: Math.floor(roll() ** 2 * 6), runs_conceded: Math.round(balls * (0.7 + roll())), balls_bowled: balls, maidens: once(0.12) };
  const [fields, bowls] = [i % 9 === 8, i % 5 < 3];
  return {
    user_id: `p${i}`,
    batting: !fields && once(0.8) ? [batting] : [],
    bowling: !fields && bowls ? [bowling] : [],
    fielding: { catches: once(0.35), stumpings: once(i === 4 ? 0.3 : 0), run_outs: once(0.08) },
  };
}

/** A club's season made up with dice that always fall alike, and added up as the site does it. */
export function playedSeason({ club, players = 20, matches = 12, names = [], dice = 1 }: SeasonOptions = {}): ClubStatsExport {
  let seed = dice;
  const roll = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const everyone: Record<string, LeaderboardPlayer> = {};
  for (let i = 0; i < players; i++) {
    const acc = { ...emptyAcc(), name: names[i] ?? `Player ${i + 1}`, avatar_url: null };
    for (let n = 0; n < matches; n++) if (roll() > 0.3) applyPlayerMatch(acc, playedBy(i, roll), 1);
    everyone[`p${i}`] = acc;
  }
  const data = leaderboardFromPlayers(everyone);
  return { club: { id: "c1", name: "Harbour Kites Cricket Club", short_name: "HKC", logo_url: null, ...club }, data, rows: clubStatsRows(data), matches };
}
