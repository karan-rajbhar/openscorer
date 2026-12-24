// @vitest-environment node
import {
  MAX_REGISTRATION_NAME,
  MAX_REGISTRATION_NOTE,
} from "~/lib/auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

import { MemoryDataSource, type DataSource } from "~/lib/firebase/datasource";

const state = { ds: new MemoryDataSource() as DataSource };

vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => state.ds,
}));

import {
  createAuction,
  MAX_REGISTRATIONS,
  setRegistrationOpen,
} from "~/lib/auction/store";
import { AUCTION_POOL, AUCTION_REGISTRATIONS } from "~/lib/auction/types";
import { POST } from "./route";

const HOST = "openscorer.example.com";
const T = "tournament-1";
/** The route's limits: a minute's registrations per address and in all. */
const PER_ADDRESS = 20;
const PER_INSTANCE = 30;

let ds: MemoryDataSource;

function request(
  body: unknown,
  headers: Record<string, string | null> = {},
): NextRequest {
  const h = new Headers({
    "Content-Type": "application/json",
    Host: HOST,
    Origin: `https://${HOST}`,
    "X-Forwarded-For": "203.0.113.7, 10.0.0.1",
  });
  for (const [k, v] of Object.entries(headers)) {
    if (v === null) h.delete(k);
    else h.set(k, v);
  }
  return new Request(`https://${HOST}/api/auction/register`, {
    method: "POST",
    headers: h,
    body: typeof body === "string" ? body : JSON.stringify(body),
  }) as unknown as NextRequest;
}

async function post(
  body: unknown,
  headers: Record<string, string | null> = {},
) {
  const res = await POST(request(body, headers));
  return { status: res.status, headers: res.headers, body: await res.json() };
}

const from = (address: string) => ({ "X-Forwarded-For": address });
const stored = () => ds.all(AUCTION_REGISTRATIONS);

let run = 0;

beforeEach(async () => {
  // The limits are counted per minute in the route's memory: each test
  // starts well after the last one's window.
  run += 1;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 16, 10) + run * 600_000));
  ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Organiser" }],
    tournaments: [{ id: T, name: "League", created_by: "org", club_id: null }],
  });
  state.ds = ds;
  await createAuction(ds, "org", T);
  await setRegistrationOpen(ds, "org", T, true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /api/auction/register", () => {
  it("stores a registration that waits for an organiser", async () => {
    const users = structuredClone(ds.all("users"));
    const res = await post({
      auctionId: T,
      name: "  Ravi   Kumar ",
      role: "bowler",
      batting_hand: "left",
      bowling_style: "left_arm_orthodox",
      note: "Free on Sundays",
      website: "",
    });
    expect(res.status).toBe(200);
    // Only that it was taken: nothing of what is stored comes back.
    expect(res.body).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(stored()).toEqual([
      expect.objectContaining({
        auction_id: T,
        name: "Ravi Kumar",
        role: "bowler",
        batting_hand: "left",
        bowling_style: "left_arm_orthodox",
        note: "Free on Sundays",
        status: "pending",
        player_id: null,
      }),
    ]);
    // No account, no profile, nobody in the pool.
    expect(ds.all("users")).toEqual(users);
    expect(ds.all("users_private")).toEqual([]);
    expect(ds.all(AUCTION_POOL)[0]!.players).toEqual([]);
  });

  it("takes a name alone, and keeps only choices the app knows", async () => {
    const res = await post({
      auctionId: T,
      name: "Asha",
      role: "captain",
      batting_hand: null,
      email: "asha@example.org",
      phone: "+91 98765 43210",
    });
    expect(res.status).toBe(200);
    const [row] = stored();
    expect(row).toMatchObject({ name: "Asha", role: null, note: null });
    // Contact details sent anyway are not kept.
    expect(JSON.stringify(row)).not.toMatch(/example\.org|98765/);
  });

  it("counts the same name sent twice as one registration", async () => {
    await post({ auctionId: T, name: "Ravi Kumar" });
    const again = await post({ auctionId: T, name: "ravi kumar" });
    expect(again.status).toBe(200);
    expect(stored()).toHaveLength(1);
  });

  it("answers 409 while registration is closed", async () => {
    await setRegistrationOpen(ds, "org", T, false);
    const closed = await post({ auctionId: T, name: "Ravi Kumar" });
    expect(closed.status).toBe(409);
    expect(closed.body).toEqual({
      error: { code: "closed", message: "Registration is closed" },
    });
    // A tournament with no auction reads the same.
    const none = await post({ auctionId: "tournament-9", name: "Ravi Kumar" });
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe("closed");
    expect(stored()).toEqual([]);
  });

  it("words any other refusal as the store does", async () => {
    await ds.insert(
      AUCTION_REGISTRATIONS,
      Array.from({ length: MAX_REGISTRATIONS }, (_, i) => ({
        id: `r${i}`,
        auction_id: T,
        name: `Player ${i}`,
        status: "pending",
      })),
    );
    const full = await post({ auctionId: T, name: "Ravi Kumar" });
    expect(full.status).toBe(409);
    expect(full.body).toEqual({
      error: {
        code: "refused",
        message: "Registration is full. Ask the organiser",
      },
    });
    expect(stored()).toHaveLength(MAX_REGISTRATIONS);
  });

  it("answers a filled honeypot as taken and stores nothing", async () => {
    const reads = ds.billedReads;
    const res = await post({
      auctionId: T,
      name: "Ravi Kumar",
      website: "https://spam.example",
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(stored()).toEqual([]);
    expect(ds.billedReads).toBe(reads);
  });

  it("refuses other origins, other content types and large bodies", async () => {
    const body = { auctionId: T, name: "Ravi Kumar" };
    const reads = ds.billedReads;
    expect((await post(body, { Origin: "https://evil.example" })).status).toBe(
      403,
    );
    expect((await post(body, { Origin: null })).status).toBe(403);
    expect((await post(body, { "Content-Type": "text/plain" })).status).toBe(
      415,
    );
    expect((await post({ ...body, note: "x".repeat(2_100) })).status).toBe(413);
    const broken = await post("{not json");
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe("invalid_json");
    expect(stored()).toEqual([]);
    expect(ds.billedReads).toBe(reads);
  });

  it("refuses a body it does not understand before reading anything", async () => {
    const reads = ds.billedReads;
    const cases: unknown[] = [
      { auctionId: T },
      { auctionId: T, name: "" },
      { auctionId: T, name: "   " },
      { auctionId: T, name: "R" },
      { auctionId: T, name: 7 },
      { auctionId: T, name: "x".repeat(MAX_REGISTRATION_NAME + 1) },
      { auctionId: "a/b", name: "Ravi Kumar" },
      { name: "Ravi Kumar" },
      { auctionId: T, name: "Ravi Kumar", role: "x".repeat(41) },
      { auctionId: T, name: "Ravi Kumar", batting_hand: ["left"] },
      {
        auctionId: T,
        name: "Ravi Kumar",
        note: "x".repeat(MAX_REGISTRATION_NOTE + 1),
      },
      { auctionId: T, name: "Ravi Kumar", website: 1 },
      ["Ravi Kumar"],
      null,
    ];
    for (const body of cases) {
      const res = await post(body);
      expect([body, res.status]).toEqual([body, 400]);
      expect(res.body.error.code).toBe("invalid_registration");
      expect(res.body.error.message).toEqual(expect.any(String));
    }
    expect(stored()).toEqual([]);
    expect(ds.billedReads).toBe(reads);
  });

  it("says which field to put right", async () => {
    const name = await post({ auctionId: T, name: " " });
    expect(name.body.error.message).toBe(
      `Enter your name, up to ${MAX_REGISTRATION_NAME} characters`,
    );
    const note = await post({
      auctionId: T,
      name: "Ravi Kumar",
      note: "x".repeat(MAX_REGISTRATION_NOTE + 1),
    });
    expect(note.body.error.message).toBe(
      `Keep the note to ${MAX_REGISTRATION_NOTE} characters`,
    );
  });

  it("takes a hall of players behind one Wi-Fi, and no script, before any read", async () => {
    for (let i = 0; i < PER_ADDRESS; i += 1) {
      const res = await post({ auctionId: T, name: `Player ${i}` });
      expect(res.status).toBe(200);
    }
    const reads = ds.billedReads;
    const over = await post({ auctionId: T, name: "One too many" });
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe("rate_limited");
    expect(over.headers.get("retry-after")).toBe("60");
    expect(over.headers.get("cache-control")).toBe("no-store");
    expect(ds.billedReads).toBe(reads);
    expect(stored()).toHaveLength(PER_ADDRESS);

    // Someone else is not held up, and the minute passes.
    const other = await post(
      { auctionId: T, name: "Someone else" },
      from("198.51.100.4"),
    );
    expect(other.status).toBe(200);
    vi.setSystemTime(Date.now() + 61_000);
    expect((await post({ auctionId: T, name: "A minute on" })).status).toBe(
      200,
    );
  });

  it("counts requests that name no address together", async () => {
    const anonymous = { "X-Forwarded-For": null };
    for (let i = 0; i < PER_ADDRESS; i += 1) {
      const res = await post({ auctionId: T, name: `Player ${i}` }, anonymous);
      expect(res.status).toBe(200);
    }
    expect(
      (await post({ auctionId: T, name: "One too many" }, anonymous)).status,
    ).toBe(429);
  });

  it("limits everyone together, whatever address a script claims", async () => {
    for (let i = 0; i < PER_INSTANCE; i += 1) {
      const res = await post(
        { auctionId: T, name: `Player ${i}` },
        from(`198.51.100.${i}`),
      );
      expect(res.status).toBe(200);
    }
    const reads = ds.billedReads;
    const over = await post(
      { auctionId: T, name: "One too many" },
      from("192.0.2.200"),
    );
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("60");
    expect(ds.billedReads).toBe(reads);
    expect(stored()).toHaveLength(PER_INSTANCE);
  });

  it("does not spend the limit on requests it refuses unread", async () => {
    for (let i = 0; i < PER_ADDRESS * 2; i += 1) {
      expect((await post({ auctionId: T, name: "" })).status).toBe(400);
      expect(
        (await post({ auctionId: T, name: "Bot", website: "x" })).status,
      ).toBe(200);
    }
    expect((await post({ auctionId: T, name: "Ravi Kumar" })).status).toBe(200);
  });

  it("answers a failure in general words and logs nothing that was typed", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    state.ds = {
      getById: async () => {
        throw Object.assign(new Error("could not store Ravi Kumar"), {
          code: 14,
        });
      },
    } as unknown as DataSource;
    const res = await post({
      auctionId: T,
      name: "Ravi Kumar",
      note: "Free on Sundays",
    });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: "internal",
        message: "Could not send your registration. Try again",
      },
    });
    expect(logged).toHaveBeenCalledTimes(1);
    const text = JSON.stringify(logged.mock.calls);
    expect(text).not.toMatch(/Ravi|Sundays/);
    expect(logged.mock.calls[0]![1]).toMatchObject({ kind: "Error", code: 14 });
  });
});
