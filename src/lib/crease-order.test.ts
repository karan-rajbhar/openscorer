import { describe, expect, it } from "vitest";
import { creaseOrder, strikerIsFirst } from "./crease-order";

const innings = (...stands: [string, string][]) => ({
  batting_performances: ["a", "b", "c", "d"].map((user_id, i) => ({ user_id, batting_position: i + 1 })),
  partnerships: stands.map(([batsman1_id, batsman2_id]) => ({ batsman1_id, batsman2_id })),
});

describe("the rows of the two at the crease", () => {
  it("are in the order they came in, whoever faces", () => {
    expect(creaseOrder(innings(), "a", "b")).toEqual(["a", "b"]);
    expect(creaseOrder(innings(), "b", "a")).toEqual(["a", "b"]);
    // A stand starts with whoever faced its first ball.
    expect(creaseOrder(innings(["b", "a"]), "a", "b")).toEqual(["a", "b"]);
  });

  it("give a new batter the row of the one who is out", () => {
    // The first batter is out: the second one stays where they are.
    expect(creaseOrder(innings(["a", "b"]), "c", "b")).toEqual(["c", "b"]);
    expect(creaseOrder(innings(["a", "b"]), "b", "c")).toEqual(["c", "b"]);
    expect(creaseOrder(innings(["a", "b"], ["b", "c"]), "c", "b")).toEqual(["c", "b"]);
    expect(creaseOrder(innings(["a", "b"], ["b", "c"], ["c", "d"]), "d", "c")).toEqual(["c", "d"]);
  });

  it("keep the row of the one who is out empty until somebody is in", () => {
    expect(creaseOrder(innings(["a", "b"]), null, "b")).toEqual([null, "b"]);
    expect(creaseOrder(innings(["a", "b"]), "a", null)).toEqual(["a", null]);
  });

  it("follow a batter who retires and comes back", () => {
    expect(creaseOrder(innings(["a", "b"], ["c", "b"], ["c", "d"]), "a", "c")).toEqual(["c", "a"]);
  });

  it("hold through two wickets the server has not heard of yet", () => {
    const over = [
      { batsman_id: "a", non_striker_id: "b" },
      { batsman_id: "c", non_striker_id: "a" },
      { batsman_id: "c", non_striker_id: "d" },
    ];
    // b out, c in for them; then a out, d in for them.
    expect(creaseOrder(innings(["a", "b"]), "c", "d", over)).toEqual(["d", "c"]);
    // The same once it has.
    expect(creaseOrder(innings(["a", "b"], ["c", "a"], ["c", "d"]), "c", "d", over)).toEqual(["d", "c"]);
  });

  it("stay put with no batting order to go by", () => {
    expect(creaseOrder({}, "x", "y")).toEqual(creaseOrder({}, "y", "x"));
    expect(creaseOrder(null, null, undefined)).toEqual([null, null]);
  });

  it("hold as they are shown, with no history", () => {
    expect(creaseOrder({}, "d", "c", [], ["b", "c"])).toEqual(["d", "c"]);
    expect(creaseOrder({}, "c", "b", [], ["b", "c"])).toEqual(["b", "c"]);
  });

  it("put whoever bats on alone in the upper one, and leave them there when somebody comes late", () => {
    const alone = { ...innings(["a", "b"]), lone_batter_id: "b" };
    expect(creaseOrder(alone, "b", null)).toEqual(["b", null]);
    expect(creaseOrder(alone, "b", null, [], [null, "b"])).toEqual(["b", null]);
    expect(creaseOrder(innings(["a", "b"]), "b", "c", [], ["b", null])).toEqual(["b", "c"]);
    // A page that was opened while they were alone, and follows the live scorecard since.
    expect(creaseOrder(alone, "b", "c")).toEqual(["c", "b"]);
  });

  it("say which row the striker's is", () => {
    expect(strikerIsFirst(["a", "b"], "a", "b")).toBe(true);
    expect(strikerIsFirst(["a", "b"], "b", "a")).toBe(false);
    // One of them yet to be chosen: theirs is the empty row.
    expect(strikerIsFirst([null, "b"], null, "b")).toBe(true);
    expect(strikerIsFirst(["a", null], null, "a")).toBe(false);
    expect(strikerIsFirst(["a", null], "a", null)).toBe(true);
    expect(strikerIsFirst([null, "b"], "b", null)).toBe(false);
    expect(strikerIsFirst([null, null], null, null)).toBe(true);
  });
});
