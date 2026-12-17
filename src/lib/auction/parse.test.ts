// @vitest-environment node
import { describe, expect, it } from "vitest";
import { poolOf } from "./parse";

describe("a pool as stored", () => {
  it("reads a player's figures, the ones kept before and the ones since", () => {
    const pool = poolOf({
      id: "t",
      version: 3,
      players: [
        {
          id: "old",
          name: "Old",
          stats: { matches: 4, runs: 98, wickets: 1, strike_rate: 144.1 },
        },
        {
          id: "new",
          name: "New",
          added_new: true,
          stats: {
            matches: 20,
            runs: 612,
            wickets: 17,
            strike_rate: 128.57,
            economy: 7.5,
            innings: 18,
            highest: 88,
            highest_not_out: true,
            average: null,
            best: "4/21",
            overs: 41.2,
            catches: "9",
          },
        },
      ],
    })!;
    const [old, fresh] = pool.players;
    // Nothing is made up for what was not kept.
    expect(old!.stats).toEqual({
      matches: 4,
      runs: 98,
      wickets: 1,
      strike_rate: 144.1,
      economy: null,
    });
    expect(old!.added_new).toBeUndefined();
    expect(fresh!.added_new).toBe(true);
    expect(fresh!.stats).toEqual({
      matches: 20,
      runs: 612,
      wickets: 17,
      strike_rate: 128.57,
      economy: 7.5,
      innings: 18,
      highest: 88,
      highest_not_out: true,
      average: null,
      best: "4/21",
      overs: 41.2,
    });
  });
});
