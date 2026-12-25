import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Doc } from "./firebase/datasource";
import { matchShareSummary, type ShareMatch } from "./match-share";

const seed = JSON.parse(
  readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8"),
) as Record<string, Doc[]>;
const byStatus = (status: string) =>
  seed.matches!.find((m) => m.status === status) as unknown as ShareMatch;

describe("matchShareSummary", () => {
  it("puts the live score and the chase in the preview", () => {
    const s = matchShareSummary(byStatus("live"));
    expect(s.title).toBe(
      "Riverside Titans vs Metropolitan Strikers — 108/3 (13.4 ov)",
    );
    expect(s.status).toBe("Live");
    expect(s.sides[0]).toMatchObject({
      score: "146/9",
      overs: "20.0",
      batting: false,
      note: "Innings closed",
    });
    expect(s.sides[1]).toMatchObject({
      score: "108/3",
      overs: "13.4",
      batting: true,
      note: "Batting now",
    });
    expect(s.footer).toBe("Metropolitan Strikers need 39 runs from 38 balls");
    expect(s.description).toBe(
      "Riverside Titans 146/9 (20.0 ov), Metropolitan Strikers 108/3 (13.4 ov). Metropolitan Strikers need 39 runs from 38 balls",
    );
  });

  it("counts the balls an innings really has: one over of a super over, fewer after rain", () => {
    const match = byStatus("live");
    const [first, chase] = match.innings_summary!;
    const said = (more: Partial<ShareMatch>) => matchShareSummary({ ...match, ...more }).footer;
    const extra = [
      { ...first!, innings_number: 3 },
      { ...chase!, innings_number: 4, total_runs: 4, total_balls: 2, total_overs: 0.2, target_runs: 12 },
    ];
    expect(said({ innings_summary: [first!, { ...chase!, is_completed: true }, ...extra] })).toBe("Metropolitan Strikers need 8 runs from 4 balls");
    expect(said({ dls_revision: { innings_number: 2, target_runs: 147, overs: 15 } })).toBe("Metropolitan Strikers need 39 runs from 8 balls (DLS target 147)");
  });

  it("tells both innings of a side that bats twice, as the page's header does", () => {
    const match = byStatus("live");
    const [one, two] = match.innings_summary!;
    const s = matchShareSummary({
      ...match,
      innings_per_side: 2,
      innings_summary: [
        { ...one!, total_runs: 306, total_wickets: 10 },
        { ...two!, total_runs: 210, total_wickets: 10, is_completed: true },
        { ...one!, id: "third", innings_number: 3, total_runs: 88, total_wickets: 3, is_completed: false },
      ],
    });
    expect(s.sides.map((x) => [x.score, x.overs])).toEqual([["306 & 88/3", null], ["210/10", null]]);
    expect(s.title).toBe("Riverside Titans vs Metropolitan Strikers — 306 & 88/3");
    expect(s.description).toContain("Riverside Titans 306 & 88/3, Metropolitan Strikers 210/10. ");
  });

  it("tells the match's own scores once a super over has decided it", () => {
    const match = byStatus("completed");
    const over = (match.innings_summary ?? []).map((inn, i) => ({ ...inn, id: `s${i}`, innings_number: 3 + i, total_runs: 9 + i, total_wickets: 1, total_balls: 6, total_overs: 1 }));
    const said = (more: Partial<ShareMatch>) => matchShareSummary({ ...match, ...more }).sides.map((s) => [s.score, s.overs]);
    expect(said({ innings_summary: [...match.innings_summary!, ...over] })).toEqual(said({}));
  });

  it("uses the result for a finished match", () => {
    const s = matchShareSummary(byStatus("completed"));
    expect(s.title).toBe(
      "Metropolitan Strikers vs Riverside Warriors — Metropolitan Strikers won by 16 runs",
    );
    expect(s.status).toBe("Result");
    expect(s.footer).toBe("Metropolitan Strikers won by 16 runs");
    expect(s.sides.map((x) => x.note)).toEqual(["", ""]);
  });

  it("says who a match was awarded to, and of nobody that they are yet to bat", () => {
    const s = matchShareSummary({
      ...byStatus("completed"),
      status: "abandoned",
      innings_summary: [],
      result_description: "Match awarded to Metropolitan Strikers: A side did not turn up",
    });
    expect(s.status).toBe("Awarded");
    expect(s.footer).toBe("Match awarded to Metropolitan Strikers: A side did not turn up");
    expect(s.description).toBe(s.footer);
    expect(s.sides.map((x) => x.note)).toEqual(["", ""]);
  });

  it("says who goes through where nobody won, in the picture on a line of its own", () => {
    const tied: ShareMatch = {
      ...byStatus("completed"),
      result_description: "Match tied",
      winning_team_id: null,
    };
    const through = { team_ids: [tied.team1_id!], cup: false };
    const s = matchShareSummary({ ...tied, through });
    const said = "Match tied. Metropolitan Strikers go through";
    expect(s.title).toBe(`Metropolitan Strikers vs Riverside Warriors — ${said}`);
    expect(s.description).toContain(`). ${said}`);
    expect(s.footer).toBe(said);
    expect(s.lines).toEqual(["Match tied", "Metropolitan Strikers go through"]);
    // Another address for the picture, which may be kept for a day.
    expect(s.version).not.toBe(matchShareSummary(tied).version);
    expect(matchShareSummary(tied).lines).toEqual(["Match tied"]);
  });

  it("shows teams only before the start, and changes version with the score", () => {
    const base = byStatus("live");
    const scheduled = matchShareSummary({
      ...base,
      status: "scheduled",
      innings_summary: [],
    });
    expect(scheduled.title).toBe("Riverside Titans vs Metropolitan Strikers");
    expect(scheduled.sides.map((x) => x.score)).toEqual([null, null]);
    expect(scheduled.sides.map((x) => x.note)).toEqual([
      "Yet to bat",
      "Yet to bat",
    ]);

    const next = {
      ...base,
      innings_summary: base.innings_summary!.map((i) =>
        i.is_completed
          ? i
          : { ...i, total_runs: (i.total_runs ?? 0) + 4, total_balls: 83 },
      ),
    };
    expect(matchShareSummary(next).version).not.toBe(
      matchShareSummary(base).version,
    );
    // The picture names both sides.
    const renamed = { ...base, team1_snapshot: { ...base.team1_snapshot!, name: "Harbour Titans" } };
    expect(matchShareSummary(renamed).version).not.toBe(matchShareSummary(base).version);
  });

  it("falls back when team snapshots are missing", () => {
    const s = matchShareSummary({
      id: "m",
      status: "scheduled",
      team1_id: "a",
      team2_id: "b",
    } as ShareMatch);
    expect(s.title).toBe("Team 1 vs Team 2");
  });
});
