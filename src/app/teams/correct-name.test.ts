// @vitest-environment node
/**
 * The name of a player without an account, typed at the ground in a hurry,
 * is put right by whoever runs the team: wherever it stands.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));

import { AUCTION_POOL } from "~/lib/auction/types";
import type { AppUser } from "~/lib/firebase/auth-types";
import { ACCOUNT_USAGE, DAILY_LIMITS, limitMessage } from "~/lib/firebase/rpc/allowance";
import { everything, UID, wholeAccount } from "~/lib/firebase/rpc/__fixtures__/whole-account";
import { serverClientFor } from "~/lib/firebase/server-client";
import type { RosterEntry } from "~/lib/firebase/types";
import { NAME_REMOVED } from "~/lib/reports/words";
import { correctPlayerName } from "./actions";

type Whole = Awaited<ReturnType<typeof wholeAccount>>;
const WRONG = "Player A2";
const RIGHT = "Asha Rao";
let its: Whole;

const signIn = (id: string | null) => {
  state.client = serverClientFor({
    ds: its.raw,
    db: its.db,
    isBlocked: async () => false,
    getUser: async () => (id ? ({ id, email: null, phone: null, user_metadata: {} } as AppUser) : null),
  });
};
const nameOf = async (id: string) => (await its.raw.getById("users", id))?.full_name;
const says = (name: string) =>
  [...everything(its.raw)].filter(([, doc]) => JSON.stringify(doc).includes(`"${name}"`)).map(([at]) => at).sort();

/** `a2` of Alpha has no account: they bat in the live match `M`, have played in `OLD`, and are up for auction. */
beforeEach(async () => {
  its = await wholeAccount();
  await its.raw.update("users", "a2", { is_placeholder: true });
  const pool = its.raw.all(AUCTION_POOL)[0]!;
  const players = (pool.players as { id: string }[]).map((p) => (p.id === "p1" ? { ...p, id: "a2", name: WRONG } : p));
  await its.raw.update(AUCTION_POOL, pool.id, { players, player_ids: players.map((p) => p.id) });
  signIn(UID);
});

describe("the name of a player without an account", () => {
  it("is right wherever it stood: the squad, the live match, the leaders, an auction's players", async () => {
    const before = says(WRONG);
    expect(before).toEqual(expect.arrayContaining(["users/a2", "teams/TA", "live_state/M", "live_scorecard/M", "auction_pool/a"]));
    expect(before.some((at) => at.startsWith("leaderboards/"))).toBe(true);

    expect(await correctPlayerName("TA", "a2", `  ${RIGHT.replace(" ", "   ")} `)).toEqual({ error: null, name: RIGHT });

    // But for the live documents of a match that is over (its page reads names fresh), and what a stream was showing.
    const stays = ["live_scorecard/OLD", "live_state/OLD", "overlay_state/M", "overlay_state/OLD"];
    expect(says(WRONG)).toEqual(stays);
    expect(says(RIGHT)).toEqual(before.filter((at) => !stays.includes(at)));
    const roster = (await its.raw.getById("teams", "TA"))!.roster as RosterEntry[];
    expect(roster.find((p) => p.user_id === "a2")!.user!.full_name).toBe(RIGHT);
    expect(await its.raw.getById("live_state", "M")).toMatchObject({ non_striker_name: RIGHT });
    // Found by it from now on.
    expect(await its.raw.getById("users", "a2")).toMatchObject({ name_lower: "asha rao", is_placeholder: true });
  });

  it("is for who runs the team, about somebody in its squad", async () => {
    signIn("a3");
    expect(await correctPlayerName("TA", "a2", RIGHT)).toEqual({ error: "Only the team's creator, captain, vice-captain or a club admin can correct its players' names" });
    signIn(null);
    expect(await correctPlayerName("TA", "a2", RIGHT)).toEqual({ error: "You must be logged in" });
    signIn("b1");
    expect(await correctPlayerName("TB", "a2", RIGHT)).toEqual({ error: "That player is not in this team's squad" });
    // The team's club runs it too.
    await its.raw.update("club_memberships", "m2", { user_id: "co" });
    signIn("co");
    expect(await correctPlayerName("TA", "a2", RIGHT)).toEqual({ error: null, name: RIGHT });
  });

  it("is their own to correct once they have an account", async () => {
    expect(await correctPlayerName("TA", "a3", RIGHT)).toEqual({ error: "Player A3 has an account, so only they can change their name" });
    // Invited by email they have none yet.
    await its.raw.update("users_private", "a2", { email: "new@mail.example" });
    expect(await correctPlayerName("TA", "a2", RIGHT)).toEqual({ error: null, name: RIGHT });
    // Profiles from before the flag tell it by their address.
    await its.raw.update("users", "a2", { is_placeholder: null });
    expect((await correctPlayerName("TA", "a2", "Bela Iyer")).error).toBe(`${RIGHT} has an account, so only they can change their name`);
    // Whoever has gone stays gone.
    await its.raw.update("users", "a2", { is_placeholder: false, is_former: true, full_name: "Former player" });
    expect(await correctPlayerName("TA", "a2", RIGHT)).toEqual({ error: "That player no longer exists" });
    expect(await nameOf("a2")).toBe("Former player");
  });

  // Whoever asked for that has no account: the privacy policy tells them that it stays so.
  it("stays off once it was taken off after a report", async () => {
    await its.raw.update("users", "a2", { full_name: NAME_REMOVED });
    expect(await correctPlayerName("TA", "a2", WRONG)).toEqual({ error: "This name was taken off after a report, so it stays off" });
    expect(await nameOf("a2")).toBe(NAME_REMOVED);
  });

  it("goes by the rules of a new player's name", async () => {
    for (const [typed, error] of [
      ["   ", "Enter the player's name"],
      // Nothing but a phone number, which would stand on a public page.
      ["98765 43210", "Enter the player's name"],
      ["A", "Enter at least 2 characters"],
      ["x".repeat(61), "Use at most 60 characters"],
      [null, "Enter the player's name"],
    ] as const) {
      expect(await correctPlayerName("TA", "a2", typed as string)).toEqual({ error });
    }
    expect(await nameOf("a2")).toBe(WRONG);
    expect(await correctPlayerName("TA", "a2", `${RIGHT} 98765 43210`)).toEqual({ error: null, name: RIGHT });
  });

  it("is not saved when it did not change, and counts as a new name when it did", async () => {
    const used = async () => ((await its.raw.getById(ACCOUNT_USAGE, UID))!.counts as Record<string, number>).player ?? 0;
    const before = everything(its.raw);
    expect(await correctPlayerName("TA", "a2", `${WRONG} `)).toEqual({ error: null, name: WRONG });
    expect(everything(its.raw)).toEqual(before);
    await correctPlayerName("TA", "a2", RIGHT);
    expect(await used()).toBe(1);
    await its.raw.update(ACCOUNT_USAGE, UID, { counts: { player: DAILY_LIMITS.player } });
    expect(await correctPlayerName("TA", "a2", "Bela Iyer")).toEqual({ error: limitMessage("player") });
    expect(await nameOf("a2")).toBe(RIGHT);
  });
});
