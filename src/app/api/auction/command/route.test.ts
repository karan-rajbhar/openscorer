// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";

const state = {
  ds: new MemoryDataSource(),
  uid: null as string | null,
};

vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.uid ? { id: state.uid } : null },
      }),
    },
  }),
}));
vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => state.ds,
}));

import { commandRate } from "~/lib/auction/command-rate";
import { liveOf, resultsOf } from "~/lib/auction/parse";
import {
  addPoolPlayers,
  createAuction,
  inviteOwner,
  saveRules,
} from "~/lib/auction/store";
import { AUCTION_LIVE, AUCTION_RESULTS } from "~/lib/auction/types";
import { POST } from "./route";

const HOST = "openscorer.example.com";
const T = "tournament-1";

function request(
  body: unknown,
  headers: Record<string, string | null> = {},
): NextRequest {
  const h = new Headers({
    "Content-Type": "application/json",
    Host: HOST,
    Origin: `https://${HOST}`,
  });
  for (const [k, v] of Object.entries(headers)) {
    if (v === null) h.delete(k);
    else h.set(k, v);
  }
  return new Request(`https://${HOST}/api/auction/command`, {
    method: "POST",
    headers: h,
    body: typeof body === "string" ? body : JSON.stringify(body),
  }) as unknown as NextRequest;
}

let n = 0;
async function rev(): Promise<number> {
  return liveOf(await state.ds.getById(AUCTION_LIVE, T))?.rev ?? 0;
}

/** Posts a command against the state as it stands. */
async function post(command: Record<string, unknown>, id?: string) {
  n += 1;
  const res = await POST(
    request({
      v: 1,
      auctionId: T,
      command: { id: id ?? `c-${n}`, rev: await rev(), ...command },
    }),
  );
  return { status: res.status, body: await res.json() };
}

beforeEach(async () => {
  n = 0;
  commandRate.reset();
  state.ds = new MemoryDataSource({
    users: [
      { id: "org", full_name: "Organiser" },
      { id: "owner", full_name: "Owner" },
      { id: "p1", full_name: "Asha" },
      { id: "p2", full_name: "Bala" },
    ],
    users_private: [{ id: "owner", email: "owner@example.org" }],
    tournaments: [{ id: T, name: "League", created_by: "org", club_id: null }],
    teams: [
      { id: "ta", name: "Lions", created_by: "org" },
      { id: "tb", name: "Tigers", created_by: "org" },
    ],
    tournament_registrations: [
      { id: "r1", tournament_id: T, team_id: "ta", status: "confirmed" },
      { id: "r2", tournament_id: T, team_id: "tb", status: "confirmed" },
    ],
  });
  const auction = await createAuction(state.ds, "org", T);
  await saveRules(state.ds, "org", T, {
    ...auction.rules,
    purse: 5_000,
    base_price: 100,
    increments: [{ from: 0, step: 50 }],
    min_squad: 1,
    max_squad: 3,
    owner_bidding: true,
  });
  await addPoolPlayers(state.ds, "org", T, ["p1", "p2"]);
  await inviteOwner(state.ds, "org", T, "ta", "owner@example.org");
  state.uid = "org";
});

describe("POST /api/auction/command", () => {
  it("runs an organiser's commands through to a sale", async () => {
    expect((await post({ type: "start" })).body).toEqual({
      ok: true,
      status: "applied",
    });
    await post({ type: "next", player_id: "p1" });
    await post({ type: "bid", team_id: "ta", amount: 100 });
    const sold = await post({ type: "sell" });
    expect(sold.status).toBe(200);
    const results = resultsOf(await state.ds.getById(AUCTION_RESULTS, T))!;
    expect(results.sales).toEqual([
      expect.objectContaining({ player_id: "p1", team_id: "ta", price: 100 }),
    ]);
  });

  it("answers a repeated send as already done", async () => {
    await post({ type: "start" });
    const stale = await rev();
    const body = {
      v: 1,
      auctionId: T,
      command: { type: "next", player_id: "p1", id: "tap-1", rev: stale },
    };
    const first = await (await POST(request(body))).json();
    const again = await (await POST(request(body))).json();
    expect([first.status, again.status]).toEqual(["applied", "duplicate"]);
  });

  it("words a refusal by the rules, with its code", async () => {
    await post({ type: "start" });
    await post({ type: "next", player_id: "p1" });
    const low = await post({ type: "bid", team_id: "ta", amount: 10 });
    expect(low.status).toBe(409);
    expect(low.body.error).toEqual({
      code: "bid_too_low",
      message: "The bid is below the next step",
    });
  });

  it("lets a team's owner bid for it and nothing else", async () => {
    await post({ type: "start" });
    await post({ type: "next", player_id: "p1" });
    state.uid = "owner";
    expect(
      (await post({ type: "bid", team_id: "ta", amount: 100 })).status,
    ).toBe(200);
    const other = await post({ type: "bid", team_id: "tb", amount: 150 });
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe("not_your_team");
    const sell = await post({ type: "sell" });
    expect(sell.status).toBe(403);
    expect(sell.body.error.code).toBe("not_allowed");
  });

  it("refuses someone with no part in the auction", async () => {
    await post({ type: "start" });
    state.uid = "p2";
    expect((await post({ type: "next", player_id: "p1" })).status).toBe(403);
    state.uid = null;
    const anonymous = await post({ type: "next", player_id: "p1" });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe("not_authenticated");
  });

  it("stops a flood from one person before reading anything", async () => {
    await post({ type: "start" });
    const sent = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        post({ type: "screen", screen: "purses" }, `flood-${i}`),
      ),
    );
    const refused = sent.filter((res) => res.status === 429);
    expect(refused.length).toBeGreaterThanOrEqual(10);
    expect(refused[0]!.body.error.code).toBe("too_many");
    // Someone else is not held up by it.
    state.uid = "owner";
    expect((await post({ type: "close" })).status).not.toBe(429);
  });

  it("refuses other origins, other content types and large bodies", async () => {
    const body = {
      v: 1,
      auctionId: T,
      command: { type: "start", id: "a", rev: 0 },
    };
    expect(
      (await POST(request(body, { Origin: "https://evil.example" }))).status,
    ).toBe(403);
    expect((await POST(request(body, { Origin: null }))).status).toBe(403);
    expect(
      (await POST(request(body, { "Content-Type": "text/plain" }))).status,
    ).toBe(415);
    expect(
      (await POST(request({ ...body, pad: "x".repeat(9_000) }))).status,
    ).toBe(413);
    expect((await POST(request("{not json"))).status).toBe(400);
    expect(liveOf(await state.ds.getById(AUCTION_LIVE, T))).toBeNull();
  });

  it("refuses what it does not understand before reading anything", async () => {
    const reads = state.ds.billedReads;
    const cases: unknown[] = [
      { v: 1, auctionId: "a/b", command: { type: "start", id: "a", rev: 0 } },
      { v: 1, auctionId: T, command: { type: "explode", id: "a", rev: 0 } },
      { v: 1, auctionId: T, command: { type: "bid", id: "a", rev: 0 } },
      {
        v: 1,
        auctionId: T,
        command: { type: "bid", team_id: "ta", amount: 1.5, id: "a", rev: 0 },
      },
      { v: 1, auctionId: T, command: { type: "start", rev: 0 } },
    ];
    for (const body of cases) {
      const res = await POST(request(body));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("invalid_command");
    }
    expect(state.ds.billedReads).toBe(reads);
  });

  it("tells an older screen which versions it still takes", async () => {
    const res = await POST(
      request({
        v: 9,
        auctionId: T,
        command: { type: "start", id: "a", rev: 0 },
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "unsupported_version", message: expect.any(String) },
      supportedVersions: [1],
    });
  });
});

/**
 * The wire format spelled out without the validation library, so an
 * upgrade of it cannot quietly change what an open screen's command means.
 */
describe("the command contract, version 1", () => {
  it("takes every action a screen sends", async () => {
    await post({ type: "start" });
    const sent: Array<[Record<string, unknown>, number]> = [
      [{ type: "screen", screen: "purses" }, 200],
      [{ type: "next", player_id: "p1" }, 200],
      [{ type: "bid", team_id: "ta", amount: 100 }, 200],
      [{ type: "undo" }, 200],
      [{ type: "unsold" }, 200],
      [{ type: "assign", player_id: "p1", team_id: "tb", price: 0 }, 200],
      [{ type: "release", player_id: "p1" }, 200],
      [{ type: "pause" }, 200],
      [{ type: "resume" }, 200],
      [{ type: "next" }, 409],
      [{ type: "close" }, 409],
      [{ type: "sell" }, 409],
      [{ type: "finish" }, 200],
      [{ type: "reopen" }, 200],
    ];
    for (const [command, status] of sent) {
      const res = await post(command);
      expect([command.type, res.status]).toEqual([command.type, status]);
    }
  });
});
