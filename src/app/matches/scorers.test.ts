import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { ACCOUNT_USAGE, DAILY_LIMITS } from "~/lib/firebase/rpc/allowance";
import { serverClientFor } from "~/lib/firebase/server-client";
import {
  getInvitedScorers,
  getInvitedStreamers,
  inviteToApp,
  takeScorerInviteBack,
  takeStreamerInviteBack,
} from "~/app/invitations/actions";
import { addMatchScorer, removeMatchScorer, searchScorers } from "./mutations";
import {
  addMatchStreamer,
  inviteMatchStreamer,
  removeMatchStreamer,
} from "./streamers";

let ds: MemoryDataSource;

function signIn(id: string) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
  });
}

beforeEach(async () => {
  ds = new MemoryDataSource({
    users_private: [{ id: "chen", email: "chen@mail.example" }],
    matches: [
      { id: "m1", status: "live", created_by: "maker", match_admins: ["maker", "bala"] },
    ],
  });
  // With the search keys a name search reads.
  await derivedFieldsDataSource(ds).insert(
    "users",
    ["maker", "bala", "chen", "outsider"].map((id) => ({
      id,
      full_name: `${id} Test`,
    })),
  );
  signIn("maker");
});

const scorers = async () => (await ds.getById("matches", "m1"))!.match_admins;
const lookUps = async () =>
  ((await ds.getById(ACCOUNT_USAGE, "maker"))?.counts as
    | Record<string, number>
    | undefined)?.email_lookup ?? 0;

describe("finding a scorer by email", () => {
  it("counts an address nobody has like one somebody has", async () => {
    expect((await searchScorers("chen@mail.example")).data).toHaveLength(1);
    expect(await lookUps()).toBe(1);
    expect(await searchScorers("nobody@mail.example")).toEqual({
      data: [],
      error: null,
    });
    expect(await lookUps()).toBe(2);
  });

  it("answers the same for both once the day's searches are used up", async () => {
    for (let i = 0; i < DAILY_LIMITS.email_lookup; i++) {
      await searchScorers(`guess${i}@mail.example`);
    }
    const known = await searchScorers("chen@mail.example");
    expect(known).toEqual(await searchScorers("nobody@mail.example"));
    expect(known.error).toMatch(/today's limit for searches by email/);
    const add = await addMatchScorer("m1", "chen@mail.example");
    expect(add.error).toMatch(/today's limit/);
    expect(await scorers()).toEqual(["maker", "bala"]);
    // A search by name goes on.
    expect((await searchScorers("chen")).data).toHaveLength(1);
  });

  it("does not look up or count an address still being typed", async () => {
    for (const typed of ["chen@", "chen@mail", "chen@mail.", "chen@mail.e"]) {
      expect(await searchScorers(typed)).toEqual({ data: [], error: null });
    }
    expect(await lookUps()).toBe(0);
  });
});

/** Asked to score, and asked to run the stream's graphics. */
const KINDS = [
  ["a scorer", "scorer_match_ids", getInvitedScorers, takeScorerInviteBack, inviteToApp],
  ["a streamer", "streamer_match_ids", getInvitedStreamers, takeStreamerInviteBack, inviteMatchStreamer],
] as const;

describe.each(KINDS)("%s invited who is not here yet", (_, list, getInvited, takeBack) => {
  beforeEach(async () => {
    await ds.insert("invitations", [
      {
        id: "i1",
        email: "new@mail.example",
        invited_by: "maker",
        status: "pending",
        [list]: ["m1"],
        created_at: "2026-03-01T10:00:00.000Z",
      },
    ]);
  });

  it("is told to the match's scorers, who may take the invite back", async () => {
    signIn("bala");
    expect((await getInvited("m1")).data).toMatchObject([
      { id: "i1", email: "new@mail.example" },
    ]);
    expect(await takeBack("i1", "m1")).toEqual({ error: null });
    expect(await getInvited("m1")).toEqual({ data: [], error: null });
  });

  it("is nobody else's business", async () => {
    signIn("outsider");
    const refusal = "You do not have permission to score this match.";
    expect(await getInvited("m1")).toEqual({ data: null, error: refusal });
    expect(await takeBack("i1", "m1")).toEqual({ error: refusal });
    // Not a match of theirs, whatever they send.
    expect((await takeBack("i1", "m2")).error).toBe(refusal);
    expect((await ds.getById("invitations", "i1"))?.status).toBe("pending");
  });
});

describe("two changes to a match's scorers at once", () => {
  /** `other` happens right after the action has read the match for a change. */
  function meanwhile(after: number, other: () => void, table = "matches") {
    let reads = 0;
    for (const method of ["getById", "query", "getByIds"] as const) {
      const real = ds[method].bind(ds) as (...args: unknown[]) => Promise<unknown>;
      vi.spyOn(ds, method).mockImplementation((async (...args: unknown[]) => {
        const rows = await real(...args);
        if (args[0] === table && ++reads === after) other();
        return rows;
      }) as never);
    }
  }

  it("does not bring back a scorer removed while another is added", async () => {
    meanwhile(2, () => {
      void ds.update("matches", "m1", { match_admins: ["maker"] });
    });
    expect((await addMatchScorer("m1", "chen")).success).toBe(true);
    expect(await scorers()).toEqual(["maker", "chen"]);
  });

  it("does not drop a scorer added while another is removed", async () => {
    meanwhile(2, () => {
      void ds.update("matches", "m1", {
        match_admins: ["maker", "bala", "chen"],
      });
    });
    expect((await removeMatchScorer("m1", "bala")).success).toBe(true);
    expect(await scorers()).toEqual(["maker", "chen"]);
  });

  it("lets nobody in who was removed themselves meanwhile", async () => {
    signIn("bala");
    meanwhile(2, () => {
      void ds.update("matches", "m1", { match_admins: ["maker"] });
    });
    expect((await addMatchScorer("m1", "chen")).success).toBe(false);
    expect(await scorers()).toEqual(["maker"]);
  });

  it("nor through an invite by email", async () => {
    signIn("bala");
    meanwhile(2, () => {
      void ds.update("matches", "m1", { match_admins: ["maker"] });
    });
    const invite = await (state.client as ReturnType<typeof serverClientFor>).rpc(
      "invite_email",
      { p_email: "chen@mail.example", p_match_id: "m1" },
    );
    expect(invite.error).toBeTruthy();
    expect(await scorers()).toEqual(["maker"]);
  });

  it.each(
    KINDS.flatMap((kind) => [
      ["one that holds more", ["m3"], "pending", ...kind] as const,
      ["one that ends with it", [], "revoked", ...kind] as const,
    ]),
  )("does not bring back a match taken out of an invite while another is added: %s (%s, %s, %s)", async (_which, left, status, _kind, list, getInvited, _takeBack, inviteTo) => {
    await ds.insert("matches", [{ id: "m2", created_by: "maker" }]);
    await ds.insert("invitations", [
      {
        id: "i1",
        email: "new@mail.example",
        status: "pending",
        [list]: ["m1", ...left],
      },
    ]);
    // As taking it back leaves it.
    meanwhile(
      1,
      () => {
        void ds.update("invitations", "i1", { [list]: left, status });
      },
      "invitations",
    );
    const answer = await inviteTo("new@mail.example", "m2");
    expect(answer).toMatchObject({ shareEmail: "new@mail.example" });
    vi.restoreAllMocks();
    expect((await getInvited("m1")).data).toEqual([]);
    expect((await getInvited("m2")).data).toHaveLength(1);
  });

  it("holds for the match's streamers too", async () => {
    const streamers = async () =>
      (await ds.getById("matches", "m1"))!.match_streamers;
    await ds.update("matches", "m1", { match_streamers: ["outsider"] });
    meanwhile(2, () => {
      void ds.update("matches", "m1", { match_streamers: [] });
    });
    expect(await addMatchStreamer("m1", "chen")).toEqual({
      success: true,
      error: null,
    });
    expect(await streamers()).toEqual(["chen"]);
    vi.restoreAllMocks();

    signIn("outsider");
    expect((await addMatchStreamer("m1", "outsider")).success).toBe(false);
    expect((await removeMatchStreamer("m1", "chen")).success).toBe(false);
    signIn("bala");
    expect((await addMatchStreamer("m1", "chen")).error).toMatch(/already/);
    expect((await removeMatchStreamer("m1", "chen")).success).toBe(true);
    expect(await streamers()).toEqual([]);
  });

  it("keeps the match's creator, and strangers out", async () => {
    expect((await removeMatchScorer("m1", "maker")).error).toMatch(/creator/);
    signIn("outsider");
    expect((await removeMatchScorer("m1", "bala")).success).toBe(false);
    expect((await addMatchScorer("m1", "outsider")).success).toBe(false);
    expect(await scorers()).toEqual(["maker", "bala"]);
  });
});
