/** What the shared pieces say, in the plainest look there can be. How it looks is each look's own. */
import { describe, expect, it, vi } from "vitest";
import { drawElement } from "~/test/draw-element";
import { ODD, type OddMatch } from "~/test/odd-matches";
import { withPlainLook } from "~/test/plain-look";
import { plainLook } from "~/test/plain-parts";
import { galleryMatch } from "../gallery-data";
import { CARD_BODY, rowHeight } from "../parts";
import { inningsTeamName } from "../shared";
import type { OverlayElementId } from "../types";
import { pieceMotion, PIECES } from ".";

withPlainLook(plainLook(PIECES));

type Options = { variant?: string; kind?: string };

/** A piece about an odd match. */
function drawOdd(odd: OddMatch, id: OverlayElementId, options: Options): { words: string; html: string } {
  const { state, match, snapshots } = odd;
  const all = match?.innings ?? [];
  const innings = all.find((i) => i.innings_number === state.innings_number) ?? all.at(-1);
  const strap = { id: "s", type: "message", title: "", durationMs: 1 };
  const given = {
    state,
    match,
    ...(snapshots !== undefined && { snapshots, table: snapshots?.pointsTable, board: snapshots?.leaderboard, fixture: snapshots?.nextFixture }),
    ...(["scorecard", "bowlingCard", "fallOfWickets"].includes(id) && { innings, teamName: innings && inningsTeamName(state, innings, match?.team1_id) }),
    ...(["result", "matchSummary", "inningsBreak", "playerOfTheMatch"].includes(id) && { innings: all }),
    ...(["newBatter", "newBowler", "thisOver", "breakStrap"].includes(id) && { strap }),
  };
  if ("innings" in given && !given.innings) return { words: "", html: "" };
  return drawElement("plain", id, options, given as never);
}

/** What it says. */
const told = (odd: OddMatch, id: OverlayElementId, options: Options = {}) => drawOdd(odd, id, options).words;

const VARIANTS: Partial<Record<OverlayElementId, string[]>> = {
  batterLowerThird: ["strap", "figures", "last_out"],
  bowlerLowerThird: ["strap", "figures"],
  partnership: ["strap", "card", "split"],
  thisOver: ["strap", "card"],
  winPredictor: ["strap", "card"],
  projectedScore: ["strap", "card"],
  playingXi: ["team1", "both"],
  playerProfile: ["career", "tournament"],
  scorecard: ["full", "batting"],
};

describe.each(Object.entries(ODD))("in %s", (_, odd) => {
  it("no piece says anything of what nobody knows, breaks off, or keeps a place for nothing", () => {
    for (const id of Object.keys(PIECES) as OverlayElementId[]) {
      const cases: Options[] = id === "breakStrap" ? ["rain_delay", "innings_break"].flatMap((kind) => [{ kind }, { kind, variant: "card" }]) : (VARIANTS[id] ?? [undefined]).map((variant) => ({ variant }));
      for (const options of cases) {
        const { words, html } = drawOdd(odd, id, options);
        const which = `${id} ${options.variant ?? ""} ${options.kind ?? ""}`;
        expect(words, which).not.toMatch(/null|undefined|NaN|Infinity|&\s*$|\band\s*$|·\s*$/);
        expect(html, which).not.toMatch(/<(footer|dl|ol)\b[^>]*><\/\1>|<div role="table"[^>]*><\/div>/);
      }
    }
  });
});

describe("what matters most in an ordinary match", () => {
  it.each<[OverlayElementId, Options & { state?: "first" | "break" | "result" }, RegExp]>([
    ["partnership", { variant: "strap" }, /6th wicket partnership Ravi Iyer and Ben Carter 4 5 balls Iyer 3 \(\d+\) Carter 1 \(\d+\)/],
    ["thisOver", { variant: "strap" }, /4 runs 138-5 18\.4 overs 0 1 1 2/],
    ["winPredictor", { variant: "strap" }, /Estimate Win predictor RIV 14% HAW 86%/],
    // Nothing to win yet: where the first innings is going.
    ["winPredictor", { state: "first" }, /Projected score Estimate after 12\.2 overs 164 at this rate/],
    ["projectedScore", { variant: "strap" }, /Estimate · Harbour Hawks Projected score 164 at this rate/],
    ["breakStrap", { kind: "innings_break", state: "break" }, /Harbour Hawks Innings break 156-5 20 overs Riverside Rangers need 157 from 20 overs/],
    ["inningsBreak", {}, /Harbour Hawks Innings break 156-5 20 overs/],
    ["result", {}, /Harbour Hawks won by 18 runs.*Player of the match Ben Carter 2-29/],
    ["worm", {}, /Harbour Hawks 9 ahead at this stage/],
    ["runsPerOver", {}, /Best over: Riverside Rangers 18 in the 7th/],
    ["comparison", { state: "result" }, /won by 18 runs.*Both innings.*138-5.*156-5/],
  ])("%s %o", (id, options, says) => {
    expect(drawElement("plain", id, options).words).toMatch(says);
  });
});

describe("a super over", () => {
  const chase = ODD["a chase in a super over"]!;

  it("is a chase of its own, with its own score", () => {
    expect(told(chase, "chase")).toMatch(/Harbour Hawks Need 7 from 3 balls 5-0/);
    expect(told(chase, "breakStrap", { kind: "rain_delay" })).toMatch(/5-0 0\.3 overs Need 7 from 3 balls/);
    expect(told(chase, "inningsBreak")).toMatch(/Super over 11-1/);
    expect(told(chase, "comparison")).toMatch(/Scores level Both innings.*Harbour Hawks need 7 from 3 balls/);
  });

  it("has a card with those who bat in it, and nobody who waits", () => {
    const card = told(chase, "scorecard", { variant: "batting" });
    expect(card).toMatch(/Super over · Target 12/);
    expect(card).not.toMatch(/yet to bat/i);
  });

  it("stands beside the match's own scores, whoever won it", () => {
    const after = ODD["a match won in the super over"]!;
    expect(told(after, "result")).toMatch(/Harbour Hawks won \(Super Over\).*156-7.*Super over 11-1.*156-5.*Super over 12-0/);
    expect(told(after, "matchSummary")).toMatch(/RIV super over 11-1 HAW super over 12-0/);
    expect(told(after, "inningsBreak")).toBe("");
  });
});

describe("a chase that has runs and no ball that counts yet", () => {
  const { state, match } = galleryMatch("live", "normal");
  const wides = match!.innings![1]!.ball_by_ball!.slice(0, 1).map((ball) => ({ ...ball, runs_scored: 0, extras: 5, extra_type: "wide" as const }));
  const now = { total_runs: 5, total_wickets: 0, total_balls: 0 };
  const innings = match!.innings!.map((i) => (i.innings_number === 2 ? { ...i, ...now, batting_performances: [], bowling_performances: [], ball_by_ball: wides } : i));
  const early = { snapshots: null, state: { ...state, ...now, runs_needed: 152, balls_remaining: 120, required_run_rate: 7.6 }, match: { ...match!, innings } } as unknown as OddMatch;

  it("needs what is left of the target", () => {
    expect(told(early, "chase")).toMatch(/Need 152 from 120 balls 5-0/);
    expect(told(early, "matchSummary")).toMatch(/Riverside Rangers need 152 from 120 balls/);
  });

  it("is a side's innings in the summary, and has no rate", () => {
    expect(told(early, "matchSummary")).toMatch(/Riverside Rangers 5-0/);
    expect(told(early, "runRates")).toMatch(/Harbour Hawks 7\.80 Runs an over/);
  });
});

describe("a target that rain has changed", () => {
  it("is the one that everything speaks of", () => {
    const cut = ODD["a target changed by rain"]!;
    expect(told(cut, "chase")).toMatch(/Need 38 from 32 balls.*Target 98/);
    expect(told(cut, "scorecard")).toMatch(/Target 98 from 12 overs/);
    const between = ODD["a break after rain"]!;
    for (const id of ["inningsBreak", "breakStrap"] as const) {
      expect(told(between, id, { kind: "rain_delay" }), id).toMatch(/156-5.*Riverside Rangers need 98 from 12 overs/);
    }
    // Not a ball bowled: no score yet.
    expect(told(between, "chase")).not.toMatch(/0-0/);
  });
});

describe("a match that did not end on the field", () => {
  it("awarded: to whom, why, and no score that nobody made", () => {
    const words = told(ODD["an awarded match"]!, "result");
    expect(words).toMatch(/Match awarded to Harbour Hawks Riverside Rangers did not turn up/);
    expect(words).not.toMatch(/\d-\d/);
    expect(told(ODD["an awarded match"]!, "matchSummary")).toBe("");
  });

  it("abandoned: why, how far it came, and nothing that is left to do", () => {
    const abandoned = ODD["an abandoned match"]!;
    expect(told(abandoned, "result")).toMatch(/Match abandoned Rain.*101-2/);
    expect(told(abandoned, "inningsBreak")).toBe("");
  });
});

describe("a Test", () => {
  const third = ODD["the third innings of a Test"]!;

  it("says who leads by how much, where another match says what is needed", () => {
    for (const id of ["scorecard", "matchSummary", "partnership"] as const) expect(told(third, id, { variant: "card" }), id).toMatch(/Riverside Rangers trail by 49 runs/);
    expect(told(third, "chase")).toBe("");
  });

  it("has all its innings side by side, and compares the first of both", () => {
    expect(told(third, "matchSummary")).toMatch(/211-10.*398-8.*declared.*138-5/);
    const compared = told(third, "comparison");
    expect(compared).toMatch(/Harbour Hawks led by 187 runs First innings.*211-10.*398-8/);
    expect(compared).not.toMatch(/211-10.*211-10/);
    // What the charts show is not what is in play.
    for (const id of ["worm", "runsPerOver", "runRates"] as const) expect(told(third, id), id).toMatch(/First innings/);
  });

  it("is won by an innings, with both scores of a side", () => {
    expect(told(ODD["a Test won by an innings"]!, "result")).toMatch(/won by an innings and 49 runs.*211-10 & 138-10.*398-8/);
  });
});

describe("overs of eight balls", () => {
  it("count as such in every rate and figure", () => {
    const eight = ODD["overs of eight balls"]!;
    expect(told(eight, "chase")).toMatch(/70-5 8\.2 overs/);
    expect(told(eight, "bowlingCard")).toMatch(/Luke Bennett 3\.0/);
  });
});

describe("who plays", () => {
  it("is a line-up where it is not eleven", () => {
    const words = told(ODD["sides of thirteen"]!, "playingXi");
    expect(words).toMatch(/Line-up/);
    expect(words).toMatch(/Extra Player2/);
    expect(words).not.toMatch(/XI/);
  });

  it("is nobody where no player has a name; the figures are still there", () => {
    const nameless = ODD["nobody with a name"]!;
    expect(told(nameless, "playingXi")).toBe("");
    expect(told(nameless, "scorecard")).toMatch(/Batter caught 20 13/);
  });
});

describe("a match without a tournament", () => {
  const plain = ODD["a match without a tournament"]!;

  it("has no cards of one", () => {
    for (const id of ["pointsTable", "leaderboard", "nextFixture"] as const) expect(told(plain, id), id).toBe("");
    expect(told(plain, "playerProfile", { variant: "tournament" })).toBe("");
  });

  it("says of a new batter what they are, not what they have done", () => {
    expect(told(plain, "newBatter")).toMatch(/New batter · In at 138-5 Ravi Iyer All-Rounder/);
  });
});

describe("a lower third", () => {
  const strap = { id: "s", type: "message" as const, durationMs: 1, title: "" };

  it("says one over of a wicket with its last ball", () => {
    const { state } = galleryMatch("live", "normal");
    const first = { ...state, last_wicket: { ...state.last_wicket!, score: 14, wicket_number: 1, overs: 1 } };
    expect(drawElement("plain", "batterLowerThird", { variant: "last_out" }, { state: first }).words).toMatch(/14-1 1 over\b(?!s)/);
  });

  it("has the producer's own words in place of ours", () => {
    const own = { ...strap, badge: "Watch", title: "Ravi Iyer", subtitle: "Three sixes from a fifty" };
    const words = drawElement("plain", "batterLowerThird", {}, { strap: own }).words;
    expect(words).toMatch(/Watch.*Ravi Iyer.*34.*Three sixes from a fifty/);
    expect(words).not.toMatch(/Strike rate/);
  });

  it("shortens a name that comes with the strap like any other", () => {
    // Every letter is half as wide as it is high.
    const wide = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(700);
    const letters = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return (this.textContent ?? "").length * Number.parseFloat(this.style.fontSize || "0") * 0.5;
    });
    for (const id of ["newBatter", "newBowler"] as const) {
      expect(drawElement("plain", id, {}, { strap: { ...strap, title: "Maximiliano Bartholomew Featherstonehaugh-Worthington" } }).words, id).toMatch(/M\. B\. Featherstonehaugh-Worthington/);
    }
    wide.mockRestore();
    letters.mockRestore();
  });

  it("puts a text too long for a title under it", () => {
    const text = "Play starts again at 4.15pm. Twelve overs a side, the target is changed.";
    expect(drawElement("plain", "message", {}, { strap: { ...strap, form: "double", badge: "Notice", title: text } }).words).toBe("Notice Play starts again at 4.15pm Twelve overs a side, the target is changed.");
  });

  it("knows the balls of an over that the live row has forgotten", () => {
    const { state } = galleryMatch("live", "normal");
    const given = { state: { ...state, this_over_balls: null }, strap: { ...strap, badge: "End of over 18", title: "12 runs", detail: "1 4 W 6 1 0" } };
    expect(drawElement("plain", "thisOver", { variant: "strap" }, given).words).toMatch(/End of over 18.*12 runs.*1 4 W 6 1 0/);
  });
});

describe("a points table", () => {
  const { snapshots } = galleryMatch("live", "normal");
  const [first, ...rest] = snapshots.pointsTable!.rows;

  it("has ties and matches without a result only where there are any", () => {
    expect(drawElement("plain", "pointsTable").words).not.toMatch(/\bNR\b|\bT\b/);
    const table = { title: "Group A", rows: [{ ...first!, noResult: 1 }, ...rest] };
    expect(drawElement("plain", "pointsTable", {}, { table }).words).toMatch(/Group A.*\bNR\b/);
  });

  it("keeps today's sides on it, wherever they stand", () => {
    const others = Array.from({ length: 14 }, (_, i) => ({ ...first!, team: `Side ${i + 1}`, short: null, highlight: false }));
    const { words } = drawElement("plain", "pointsTable", {}, { table: { title: "Group A", rows: [...others, rest[0]!] } });
    expect(words).toMatch(/Side 9 .*15 .*Riverside Rangers/);
    expect(words).not.toMatch(/Side 10/);
  });
});

describe("a chart of fifty overs", () => {
  const { state, match } = galleryMatch("live", "normal");
  const long = { state: { ...state, overs_per_innings: 50 }, match: { ...match!, overs_per_innings: 50 } };

  it("has no part for overs that nobody has reached", () => {
    const { words } = drawElement("plain", "runRates", {}, long);
    expect(words).toMatch(/Overs 1 to 10/);
    expect(words).not.toMatch(/to 50/);
  });

  it("keeps the number of the last one in the picture", () => {
    const [, x] = /<text x="([\d.]+)"[^>]*>50<\/text>/.exec(drawElement("plain", "runsPerOver", {}, long).html)!;
    expect(Number(x) + 15).toBeLessThan(CARD_BODY.mid);
  });
});

it("a table's rows are as high as the look has them, while all have room in a card", () => {
  expect(rowHeight(9, 50)).toBe(50);
  expect((13 + 2) * rowHeight(13, 50)).toBeLessThanOrEqual(CARD_BODY.height);
});

it("every piece has the motion of its kind", () => {
  const [card, third, line] = ["card", "third", "line"].map((name) => ({ enter: { duration: 1, name } }) as never);
  const motion = pieceMotion({ card: card!, third: third!, line: line! });
  expect(Object.keys(motion).sort()).toEqual(Object.keys(PIECES).sort());
  expect([motion.scorecard, motion.chase, motion.message]).toEqual([card, third, line]);
});
