import type { StandData } from "~/components/ds/partnership";
import type { Innings } from "~/lib/match-types";

/** "1st", "2nd", "11th". */
export function ordinal(n: number): string {
  const v = n % 100;
  const s = ["th", "st", "nd", "rd"];
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/**
 * The innings' stands in order, numbered by the wicket they were for, with
 * the batters' names from the batting rows (the stored stands hold ids)
 * and the best one marked.
 */
export function standDataOf(innings: Innings, inPlay: boolean): StandData[] {
  const names = new Map(
    (innings.batting_performances ?? []).map((b) => [
      b.user_id,
      b.user?.full_name ?? "Unknown",
    ]),
  );
  const rows = innings.partnerships ?? [];
  let wicketsBefore = 0;
  const stands = rows.flatMap((p, i): StandData[] => {
    const wicket = p.wicket_number ?? null;
    // The wickets down before it, plus one: a stand a retirement closed (the
    // engine keeps the wicket count it had) and the next share a wicket.
    const n = wicketsBefore + 1;
    const fell = wicket !== null && wicket > wicketsBefore;
    if (fell) wicketsBefore = wicket;
    const runs = p.runs ?? 0;
    const balls = p.balls ?? 0;
    // A stand that never faced a ball and ended without a wicket (the
    // innings closed as it began) is not a stand.
    if (wicket === null && runs === 0 && balls === 0 && !p.is_current)
      return [];
    const split = p.batsman1_runs != null && p.batsman2_runs != null;
    return [
      {
        key: `${i}`,
        wicket: n,
        names: [
          names.get(p.batsman1_id) ?? "Unknown",
          names.get(p.batsman2_id) ?? "Unknown",
        ],
        runs,
        balls,
        shares: split
          ? [
              { runs: p.batsman1_runs ?? 0, balls: p.batsman1_balls ?? 0 },
              { runs: p.batsman2_runs ?? 0, balls: p.batsman2_balls ?? 0 },
            ]
          : null,
        // The engine leaves the last stand current when an innings ends
        // without a wicket: live only while the innings is in play.
        live: Boolean(p.is_current) && inPlay,
        unbroken: wicket === null && i === rows.length - 1,
        ending: wicket !== null && !fell ? "Retired hurt" : undefined,
      },
    ];
  });
  const best = Math.max(0, ...stands.map((s) => s.runs));
  return stands.map((s) => ({ ...s, best: best > 0 && s.runs === best }));
}

/** The best stand of an innings; the first of two as good. */
export const bestStandOf = (innings: Innings, inPlay: boolean): StandData | undefined =>
  standDataOf(innings, inPlay).find((s) => s.best);
