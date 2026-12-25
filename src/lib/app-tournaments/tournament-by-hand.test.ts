import { describe, expect, it } from "vitest";
import { withGroups } from "~/lib/tournament-scheduler";
import type { TournamentPage } from "../../../mobile/src/data/tournament";
import { roundTitle, todosOf, winnerOf } from "../../../mobile/src/tournaments/page";
import { nextRoundOf } from "../../../mobile/src/tournaments/rounds";

/**
 * Cups in which the organiser made one of the matches with New match: what the
 * app asks for next, and whom it names as the winner. Only the days tell what
 * such a match was for.
 */

const day = (n: number) => new Date(Date.UTC(2026, 6, n, 10)).toISOString();

/** A match made on day `n` and won two days later; without a winner it is still to be played. */
const made = (n: number, a: string, b: string, winner: string | null, more: object = {}) => ({
  id: `${a}-${b}-${n}`, team1_id: a, team2_id: b, team1: { id: a, name: a }, team2: { id: b, name: b }, status: winner ? "completed" : "scheduled", result_type: winner ? "win" : null, winning_team_id: winner,
  stage: null, round: null, group_name: null, title: `${a} vs ${b}`, created_at: day(n), scheduled_at: day(n), actual_end_time: winner ? day(n + 2) : null, ...more,
});
const inGroup = (group_name: string) => ({ stage: "group", round: 1, group_name });
const semi = (slot: number, a: string, b: string) => ({ stage: "knockout", round: 1, title: `Semi-final ${slot}: ${a} vs ${b}` });
const RAIN = { status: "abandoned", result_type: "no_result", winning_team_id: null };

const cup = (format: string, seeds: string[], matches: object[]) =>
  ({
    tournament: { id: "cup", status: "ongoing", tournament_format: format, knockout_seeds: seeds, knockout_made_at: day(2) },
    entries: seeds.map((id) => ({ team_id: id, status: "confirmed", team: { id, name: id } })), table: [], matches: withGroups(matches as never),
  }) as unknown as TournamentPage;
const says = (d: TournamentPage) => ({ todo: todosOf(d).map((t) => `${t.title}: ${t.note}`), winner: winnerOf(d)?.teamIds.join(" and ") ?? null });

const FINAL_TO_MAKE = { todo: ["Make the next round: Final: everything before it is played"], winner: null };
const ASKS = (a: string, b: string) => ({ todo: [`Who goes through?: ${a} or ${b}`], winner: null });
const ASKS_OF_THE_CUP = (a: string, b: string) => ({ todo: [`Who gets the cup?: ${a} or ${b}`], winner: null });
const ASKS_TWICE = { todo: ["2 matches have no winner: Say who goes through"], winner: null };
const WAITS = { todo: [], winner: null };
const wonBy = (winner: string) => ({ todo: ["Close the tournament: The final is over"], winner });

describe("a group's match that was rained off, and played after all once the semi-finals were there", () => {
  const seeds = ["a1", "b1", "a2", "b2"];
  const until = [
    made(1, "a1", "a2", null, { ...inGroup("A"), ...RAIN }), made(1, "b1", "b2", "b1", inGroup("B")),
    made(3, "a1", "b2", "a1", semi(1, "a1", "b2")), made(3, "b1", "a2", "a2", semi(2, "b1", "a2")),
  ];
  const late = made(4, "a1", "a2", "a2");
  const final = (more: object) => made(6, "a1", "a2", null, { stage: "knockout", round: 2, title: "Final: a1 vs a2", ...more });

  it("is not their final", () => {
    expect(says(cup("mixed", seeds, until))).toEqual(FINAL_TO_MAKE);
    expect(says(cup("mixed", seeds, [...until, late]))).toEqual(FINAL_TO_MAKE);
  });

  it("does not decide a final that was rained off", () => {
    const wet = final({ ...RAIN, actual_end_time: day(7) });
    expect(says(cup("mixed", seeds, [...until, wet]))).toEqual(ASKS_OF_THE_CUP("a1", "a2"));
    expect(says(cup("mixed", seeds, [...until, late, wet]))).toEqual(ASKS_OF_THE_CUP("a1", "a2"));
  });

  it("does not stand in the way of a final made with New match", () => {
    expect(says(cup("mixed", seeds, [...until, late, made(6, "a1", "a2", null)]))).toEqual(WAITS);
    expect(says(cup("mixed", seeds, [...until, late, made(6, "a1", "a2", "a1")]))).toEqual(wonBy("a1"));
  });

  it("is not their final either where the end of the semi-finals is not known", () => {
    const unknown = until.map((m) => ({ ...m, actual_end_time: null }));
    const before = made(2, "a1", "a2", "a2");
    expect(says(cup("mixed", seeds, [...unknown, before]))).toEqual(FINAL_TO_MAKE);
  });
});

describe("a semi-final that was deleted because one side did not turn up", () => {
  const seeds = ["t1", "t2", "t3", "t4"];
  const one = made(3, "t1", "t4", "t1", semi(1, "t1", "t4"));

  it("is offered again until the other plays the final", () => {
    expect(says(cup("knockout", seeds, [one]))).toEqual({ todo: ["Make a match again: Semi-final 2 was deleted"], winner: null });
    expect(says(cup("knockout", seeds, [one, made(6, "t1", "t2", null)]))).toEqual(WAITS);
    expect(says(cup("knockout", seeds, [one, made(6, "t1", "t2", "t1")]))).toEqual(wonBy("t1"));
  });

  it("is still offered when the winner of the first plays somebody who is out, or did so before", () => {
    const again = { todo: ["Make a match again: Semi-final 2 was deleted"], winner: null };
    expect(says(cup("knockout", seeds, [one, made(6, "t1", "t4", "t1")]))).toEqual(again);
    expect(says(cup("knockout", seeds, [one, made(4, "t1", "t2", "t1")]))).toEqual(again);
    // Both of it have played the winner since: nobody can tell who is through.
    expect(says(cup("knockout", seeds, [one, made(6, "t1", "t2", "t1"), made(7, "t1", "t3", "t1")]))).toEqual(again);
  });

  it("is still offered when the two of a group only make up for a day of rain", () => {
    const seeds = ["a1", "b1", "b2", "a2"];
    const rows = [
      made(1, "a1", "b2", null, { ...inGroup("A"), ...RAIN }), made(1, "b1", "a2", "b1", inGroup("B")),
      made(3, "a1", "a2", "a1", semi(1, "a1", "a2")),
    ];
    const again = { todo: ["Make a match again: Semi-final 2 was deleted"], winner: null };
    expect(says(cup("mixed", seeds, rows))).toEqual(again);
    expect(says(cup("mixed", seeds, [...rows, made(6, "a1", "b2", "b2")]))).toEqual(again);
  });

  it("can be made again and given to the other, and the final made with New match stays the final", () => {
    const both = [one, made(7, "t2", "t3", "t2", { ...semi(2, "t2", "t3"), status: "abandoned" })];
    expect(says(cup("knockout", seeds, both))).toEqual(FINAL_TO_MAKE);
    expect(says(cup("knockout", seeds, [...both, made(6, "t1", "t2", null)]))).toEqual(WAITS);
    expect(says(cup("knockout", seeds, [...both, made(6, "t1", "t2", "t1")]))).toEqual(wonBy("t1"));
  });
});

describe("a semi-final that was washed out", () => {
  const seeds = ["t1", "t2", "t3", "t4"];
  const wet = (slot: number, a: string, b: string) => made(3, a, b, null, { ...semi(slot, a, b), ...RAIN, actual_end_time: day(5) });
  const [one, two] = [made(3, "t1", "t4", "t1", semi(1, "t1", "t4")), wet(2, "t2", "t3")];
  const names = (rows: object[]) => says(cup("knockout", seeds, rows));

  it("is to be decided until one of its two plays the final", () => {
    expect(names([one, two])).toEqual(ASKS("t2", "t3"));
    // Before it was played, that was no final yet.
    expect(names([one, two, made(4, "t1", "t2", "t1")])).toEqual(ASKS("t2", "t3"));
    expect(names([one, two, made(6, "t1", "t2", null)])).toEqual(WAITS);
    expect(names([one, two, made(6, "t1", "t2", "t2")])).toEqual(wonBy("t2"));
    // The lower seed can have won the toss, and the two who are out play as well.
    expect(names([one, two, made(6, "t2", "t4", "t4"), made(6, "t3", "t1", "t3")])).toEqual(wonBy("t3"));
  });

  it("is decided the same way when there was rain on both", () => {
    const both = [wet(1, "t1", "t4"), two];
    expect(names(both)).toEqual(ASKS_TWICE);
    expect(names([...both, made(6, "t1", "t2", "t2")])).toEqual(wonBy("t2"));
    // For the third place, before the final and after it.
    expect(names([...both, made(6, "t3", "t4", "t3")])).toEqual(ASKS_TWICE);
    expect(names([...both, made(6, "t3", "t4", "t3"), made(7, "t1", "t2", "t1")])).toEqual(wonBy("t1"));
  });

  it("is played again first where that was made", () => {
    expect(names([one, two, made(6, "t2", "t3", null)])).toEqual(WAITS);
    expect(names([one, two, made(6, "t2", "t3", null, { ...RAIN, actual_end_time: day(7) })])).toEqual(ASKS("t2", "t3"));
    expect(names([one, two, made(6, "t2", "t3", null, { ...RAIN, actual_end_time: day(7) }), made(8, "t1", "t3", "t1")])).toEqual(wonBy("t1"));
    expect(names([one, two, made(6, "t2", "t3", "t3")])).toEqual(FINAL_TO_MAKE);
  });

  it("is left behind once the organisers say who goes through, and the final by one winner or two", () => {
    const through = (...team_ids: string[]) => ({ through: { team_ids, cup: false } });
    const said = [one, { ...two, ...through("t3") }];
    expect(names(said)).toEqual(FINAL_TO_MAKE);
    expect(names([{ ...wet(1, "t1", "t4"), ...through("t4") }, two])).toEqual(ASKS("t2", "t3"));
    const final = (more: object) => [...said, made(6, "t1", "t3", null, { stage: "knockout", round: 2, title: "Final: t1 vs t3", ...RAIN, actual_end_time: day(8), ...more })];
    expect(names(final({}))).toEqual(ASKS_OF_THE_CUP("t1", "t3"));
    expect(names(final(through("t3")))).toEqual(wonBy("t3"));
    expect(names(final(through("t1", "t3")))).toEqual(wonBy("t1 and t3"));
    expect(winnerOf(cup("knockout", seeds, final(through("t1", "t3"))))?.words).toBe("Joint winners");
    // They play it after all: until then nobody has won.
    expect(names([...final(through("t1", "t3")), made(9, "t1", "t3", null)])).toEqual(WAITS);
    expect(names([...final(through("t1", "t3")), made(9, "t1", "t3", "t1")])).toEqual(wonBy("t1"));
  });
});

it("a match of the two finalists that was not the final counts as it only until the final is made", () => {
  const seeds = ["t1", "t2", "t3", "t4"];
  const semis = [made(3, "t1", "t4", "t1", semi(1, "t1", "t4")), made(3, "t2", "t3", "t2", semi(2, "t2", "t3"))];
  // Nothing tells it from a final made with New match: neither has a round.
  const other = made(6, "t1", "t2", "t2");
  expect(says(cup("knockout", seeds, [...semis, other]))).toEqual(wonBy("t2"));
  expect(says(cup("knockout", seeds, [...semis, other, made(9, "t1", "t2", null)]))).toEqual(WAITS);
  expect(says(cup("knockout", seeds, [...semis, other, made(9, "t1", "t2", "t1")]))).toEqual(wonBy("t1"));
});

it("the first round is behind a cup once it is there, also when all of it was made with New match", () => {
  const seeds = ["t1", "t2", "t3"];
  const title = (rows: object[]) => roundTitle(cup("knockout", seeds, rows));
  expect(roundTitle({ ...cup("knockout", seeds, []), tournament: { tournament_format: "knockout" } } as never)).toBe("Make the first round");
  expect(title([made(5, "t2", "t3", null)])).toBe("Next round");
  expect(title([made(5, "t2", "t3", "t2")])).toBe("Next round");
  // No round comes after the final.
  expect(title([made(5, "t2", "t3", "t2"), made(8, "t1", "t2", "t1")])).toBe("The final");
  expect(title([made(5, "t2", "t3", "t2"), made(8, "t1", "t2", null, RAIN)])).toBe("The final");
  expect(title([made(5, "t2", "t3", null, RAIN)])).toBe("Next round");
});

it("a semi-final made ahead with New match is not made twice when a quarter-final is played again", () => {
  const seeds = Array.from({ length: 8 }, (_, i) => `t${i + 1}`);
  const quarter = (n: number, slot: number, a: string, b: string) => made(n, a, b, a, { stage: "knockout", round: 1, title: `Quarter-final ${slot}: ${a} vs ${b}` });
  const rest = [quarter(3, 1, "t1", "t8"), quarter(3, 2, "t4", "t5"), quarter(3, 4, "t3", "t6")];
  const ahead = made(6, "t1", "t4", null);
  const toMake = (rows: object[]) => {
    const round = nextRoundOf(cup("knockout", seeds, rows));
    return round?.kind === "knockout" ? round.fixtures.map((f) => `${f.label}: ${f.homeTeamId} vs ${f.awayTeamId}`) : round;
  };
  expect(toMake([...rest, quarter(3, 3, "t2", "t7"), ahead])).toEqual(["Semi-final 2: t2 vs t3"]);
  // The third was deleted, and made again after the semi-final.
  expect(toMake([...rest, quarter(7, 3, "t2", "t7"), ahead])).toEqual(["Semi-final 2: t2 vs t3"]);
});
