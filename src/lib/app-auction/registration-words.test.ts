import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { cameOf, decidedNote, likely, moreSaid, MOST, nearestFirst, queueFrom, sentAt, sentNote, twinOf, twinSaid, waitingSaid } from "../../../mobile/src/auction/setup/registration-words";
import { MAX_POOL } from "~/lib/auction/store";
import type { AuctionRegistration, PoolPlayer } from "~/lib/auction/types";
import type { MyPlayer } from "~/lib/my-players";
import type { FoundPlayer } from "~/lib/player-search";

const sent = (id: string, more: Partial<AuctionRegistration> = {}): AuctionRegistration => ({
  id, auction_id: "t1", name: `Player ${id}`, role: null, batting_hand: null, bowling_style: null, note: null,
  status: "pending", player_id: null, decided_by: null, created_at: "2026-12-24T09:30:00", updated_at: "2026-12-24T09:30:00", ...more,
});
const found = (id: string, name: string, more: Partial<FoundPlayer> = {}): FoundPlayer => ({ id, name, matches: 0, ...more });
const inPool = (id: string, name: string, matches?: number) => ({ id, name, username: null, avatar_url: null, stats: matches === undefined ? null : { matches } }) as unknown as PoolPlayer;
const own = (id: string, name: string, teams = 1): MyPlayer => ({ id, name, username: null, teams, latest: ["Lions"] });

const now = new Date("2026-12-24T12:00:00");
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); });

describe("a name sent in", () => {
  it("shows what they said of themselves, their note and when", () => {
    const all = sent("a", { role: "bowler", batting_hand: "left", bowling_style: "left_arm_orthodox", note: "Sundays only" });
    expect(sentNote(all, now)).toBe('Bowler · Left-hand bat · Left-arm orthodox\n"Sundays only"\nToday 09:30');
    expect(sentNote(sent("b"), now)).toBe("Today 09:30");
  });

  it("was sent today, yesterday or on a day", () => {
    expect(["2026-12-24T00:01:00", "2026-12-23T23:59:00", "2026-12-20T18:05:00", "2025-12-24T09:30:00"].map((at) => sentAt(at, now)))
      .toEqual(["Today 00:01", "Yesterday 23:59", "Sun 20 Dec 18:05", "Wed 24 Dec 2025 09:30"]);
  });
});

describe("those who wait", () => {
  it("come one after the other from the one tapped on, then those above it, and who came since at the end", () => {
    const waiting = ["e", "a", "b", "c", "d"].map((id) => sent(id));
    const from = (id: string) => queueFrom(waiting, ["a", "b", "c", "d"], id).map((r) => r.id).join("");
    expect([from("a"), from("c"), from("d")]).toEqual(["abcde", "cdabe", "dabce"]);
  });

  it("leaves out who is decided about by now", () => {
    expect(queueFrom([sent("a", { status: "approved" }), sent("b"), sent("c", { status: "rejected" })], ["a", "b", "c"], "a").map((r) => r.id)).toEqual(["b"]);
  });

  it("are counted, as far as the server gives them", () => {
    expect(MOST).toBe(MAX_POOL);
    expect([waitingSaid(1), waitingSaid(12), waitingSaid(200)]).toEqual(["1 waiting", "12 waiting", "200 or more waiting"]);
    expect([moreSaid(0), moreSaid(1), moreSaid(12)]).toEqual(["The last one waiting", "1 more after this", "12 more after this"]);
  });
});

describe("who somebody may be already", () => {
  const nobody = { pool: [], mine: [], found: [] };
  const names = (list: ReturnType<typeof likely>) => list.map((l) => `${l.player.name}: ${l.hint}`);

  it("begins with those at hand: in the player list, then on one's own teams", () => {
    const pool = [inPool("p1", "Ravi", 12), inPool("p2", "Kiran Das"), inPool("p3", "Ravi Kumar", 1)];
    const mine = [own("m1", "Ravee Kumar", 14), own("p3", "Ravi Kumar"), own("m2", "Asha Rao")];
    const others = [found("p3", "Ravi Kumar", { matches: 1 }), found("f1", "Ravi Kumar", { username: "ravik", matches: 42 })];
    expect(names(likely("Ravi Kumar", { pool, mine, found: others }))).toEqual([
      "Ravi Kumar: In the player list already · 1 match",
      "Ravee Kumar: In 14 of your teams",
      "Ravi: In the player list already · 12 matches",
      "Ravi Kumar: @ravik · 42 matches",
    ]);
  });

  it("finds the whole name of who sent in the first one alone", () => {
    expect(names(likely("amit", { ...nobody, pool: [inPool("p1", "Amit Jaiswal"), inPool("p2", "Sumit Amin")] }))).toEqual(["Amit Jaiswal: In the player list already"]);
  });

  it("says of who was found in the list, by whatever name, that they are in it", () => {
    expect(names(likely("Ravi Kumar", { ...nobody, pool: [inPool("p1", "Ravi Kumar Singh")], found: [found("p1", "Ravi Kumar Singh", { matches: 3 })] }))).toEqual(["Ravi Kumar Singh: In the player list already"]);
  });

  it("tells two of one name apart by their teams and matches", () => {
    const teams = ["Lions", "Tigers", "Bears"];
    const others = [
      found("a", "Ravi Kumar", { username: "ravik", teams, matches: 42 }),
      found("b", "Ravi Kumar", { username: "ravi2", teams: ["Hawks"], clubMember: true }),
      found("c", "Ravi Kumar", { username: "ravi3", teams: [], matches: 1 }),
    ];
    expect(likely("Ravi Kumar", { ...nobody, found: others }).map((l) => l.hint)).toEqual(["Plays for Lions, Tigers and more · 42 matches", "Plays for Hawks · Club member · No matches yet", "@ravi3 · 1 match"]);
    // Without an account the search names a team too, and it is said once.
    const from = "Hawks";
    const byName = [found("a", "Ravi Kumar", { teams: [from], from, matches: 14 }), found("b", "Ravi Kumar", { username: "ravi_kumar", from, matches: 14 })];
    expect(likely("Ravi Kumar", { ...nobody, found: byName }).map((l) => l.hint)).toEqual(["Plays for Hawks · 14 matches", "Hawks · 14 matches"]);
  });

  it("looks among those at hand for whatever is typed", () => {
    const pool = [inPool("p1", "Ravindra Shah"), inPool("p2", "Kiran Das")];
    expect(names(likely("shah", { ...nobody, pool, mine: [own("m1", "Shahid Ali")] }, true))).toEqual(["Ravindra Shah: In the player list already", "Shahid Ali: Plays for Lions"]);
  });

  it("puts the same name first among those found, then the club's own, then who has played more", () => {
    const list = [found("a", "Ravi Kumar Singh", { matches: 90 }), found("b", "Ravee Kumar", { matches: 50 }), found("c", "Ravi Kumar", { matches: 2 }), found("d", "Ravi Kumar", { matches: 9 }), found("e", "ravi  kumar", { clubMember: true })];
    expect(nearestFirst("Ravi Kumar", list).map((p) => p.id).join("")).toBe("edcba");
    // The owner of a username comes first by themselves.
    expect(nearestFirst("@ravi", list).map((p) => p.id).join("")).toBe("abcde");
  });

  it("asks once more only where the name is as good as theirs", () => {
    const list = likely("Ravi Kumar", { ...nobody, found: [found("a", "Ravi Kumar Singh"), found("b", "Ravee Kumar")] });
    expect(twinOf("Ravi Kumar", list)?.player.id).toBe("b");
    expect(twinOf("Ravi Kumar", list.slice(0, 1))).toBeNull();
    const said = (around: Partial<typeof nobody>) => twinSaid(twinOf("Ravi Kumar", likely("Ravi Kumar", { ...nobody, ...around }))!);
    expect(said({ found: [found("b", "Ravee Kumar", { teams: ["Lions"], matches: 4 })] as never })).toBe("Ravee Kumar is on OpenScorer already (Plays for Lions · 4 matches). The same person twice splits their runs and wickets. Is this somebody else?");
    expect(said({ pool: [inPool("p1", "Ravi", 4)] as never })).toBe("Ravi is in the player list already. The same person twice splits their runs and wickets. Is this somebody else?");
  });
});

describe("what came of somebody", () => {
  const was = sent("a", { name: "Ravi Kumar" });
  it("is said of a tap here, and of another organiser's", () => {
    const said = (row?: Partial<AuctionRegistration>) => cameOf(was, row && [{ ...was, ...row }, sent("b")], "me");
    expect(said({ status: "approved", decided_by: "me" })).toEqual({ text: "Ravi Kumar is in the player list", good: true });
    expect(said({ status: "rejected", decided_by: "me" })).toEqual({ text: "Ravi Kumar is not added", good: false });
    expect(said({ status: "approved", decided_by: "asha" })).toEqual({ text: "Another organiser added Ravi Kumar", good: false });
    expect(said({ status: "rejected", decided_by: "asha" })).toEqual({ text: "Another organiser left Ravi Kumar out", good: false });
    // The server gives some of those decided, and not all.
    expect(cameOf(was, [sent("b")], "me")).toEqual({ text: "Ravi Kumar is decided already", good: false });
  });

  it("stays to be read below, with whom they turned out to be", () => {
    const pool = [inPool("p1", "Ravi K"), inPool("a", "Ravi Kumar")];
    const note = (row: Partial<AuctionRegistration>) => decidedNote({ ...was, ...row }, pool, now);
    expect(note({ status: "approved", player_id: "a" })).toBe("Added · Today 09:30");
    expect(note({ status: "approved", player_id: "p1" })).toBe("Added as Ravi K · Today 09:30");
    // Taken out of the list since.
    expect(note({ status: "approved", player_id: "gone" })).toBe("Added · Today 09:30");
    expect(note({ status: "rejected", note: "Sundays only" })).toBe('Not added · Today 09:30\n"Sundays only"');
  });
});
