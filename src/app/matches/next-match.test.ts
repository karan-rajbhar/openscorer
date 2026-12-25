import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { fetchNextMatch } from "./next-match";

const NOW = Date.parse("2026-12-25T06:00:00.000Z");
const at = (time: string, day = 25) => `2026-12-${day}T${time}:00.000Z`;
const team = (name: string) => ({ id: name, name, short_name: null, logo_url: null });

/** A match of the cup, made by who runs it. */
const match = (id: string, scheduled_at: string | null, more: Partial<Doc> = {}): Doc => ({
  id,
  status: "scheduled",
  scheduled_at,
  tournament_id: "cup",
  venue: "Green Park",
  created_by: "org",
  match_admins: ["org"],
  team1_id: "Tin Shed",
  team2_id: "Copper Mill",
  team1_snapshot: team("Tin Shed"),
  team2_snapshot: team("Copper Mill"),
  ...more,
});
const over = { tournament_id: "cup", venue: "Green Park" };

/** The next one for `uid`, and what the question cost. */
async function next(uid: string, matches: Doc[]) {
  const ds = new MemoryDataSource({
    tournaments: [{ id: "cup", name: "Winter Cup", created_by: "org", club_id: null }],
    matches: [match("m0", at("03:30"), { status: "completed", match_admins: ["org", "me"] }), ...matches],
  });
  const db = serverClientFor({ ds, db: null, getUser: async () => null });
  const found = await fetchNextMatch(db, over, uid, NOW);
  return { found, id: found?.id, reads: ds.billedReads };
}

describe("the match a scorer goes on to in a tournament", () => {
  const mine = { match_admins: ["org", "me"] };

  it("is the first that is not begun and that they may score", async () => {
    const { found, reads } = await next("me", [
      match("later", at("08:00"), mine),
      match("mine", at("07:00"), mine),
      match("theirs", at("06:30")),
      match("live", at("05:00"), { ...mine, status: "live" }),
      match("elsewhere", at("06:10"), { ...mine, tournament_id: "other" }),
    ]);
    expect(found).toMatchObject({
      id: "mine",
      scheduled_at: at("07:00"),
      venue: "Green Park",
      team1: { name: "Tin Shed" },
      team2: { name: "Copper Mill" },
    });
    // The three to come, and whether the first of them is theirs too.
    expect(reads).toBeLessThanOrEqual(5);
  });

  it("is any for who runs the tournament, named in it or not", async () => {
    const others = { created_by: "someone", match_admins: ["someone"] };
    expect(await next("org", [match("b", at("08:00")), match("a", at("07:00"), others)])).toMatchObject({ id: "a" });
  });

  it("asks nothing more where the first is theirs", async () => {
    expect(await next("me", [match("a", at("07:00"), mine), match("b", at("08:00"))])).toMatchObject({ id: "a", reads: 2 });
  });

  it("is on the same ground, where two begin at the same time", async () => {
    const all = [match("p1", at("07:00"), { venue: "Pitch 1" }), match("p2", at("07:00")), match("p3", at("07:40"))];
    expect((await next("org", all)).id).toBe("p2");
  });

  it("is not one that was to be played days ago, nor one without a time, while there is another", async () => {
    const [old, open, today] = [match("old", at("06:00", 12)), match("open", null), match("today", at("05:00"))];
    expect((await next("org", [old, open, today])).id).toBe("today");
    expect((await next("org", [old])).id).toBe("old");
    expect((await next("org", [open])).id).toBe("open");
  });

  it("is today's, however many were never played", async () => {
    const old = Array.from({ length: 30 }, (_, i) => match(`old${i}`, `2026-11-${String(i + 1).padStart(2, "0")}T06:00:00.000Z`));
    expect((await next("org", [...old, match("today", at("07:00"))])).id).toBe("today");
    expect((await next("org", old)).id).toBe("old0");
    expect((await next("me", [{ ...old[7]!, ...mine }, match("theirs", at("07:00"))])).id).toBe("old7");
  });

  it("is none when nothing is left for them", async () => {
    expect((await next("org", [])).found).toBeNull();
    expect((await next("me", [match("theirs", at("07:00"))])).found).toBeNull();
  });
});
