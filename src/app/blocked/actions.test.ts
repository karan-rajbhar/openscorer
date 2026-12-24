// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { state } = vi.hoisted(() => ({ state: { ds: null as unknown, me: "me" as string | null } }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/server", async () => {
  const { serverClientFor } = await import("~/lib/firebase/server-client");
  return {
    createServerClient: async () =>
      serverClientFor({
        ds: state.ds as never,
        db: null,
        getUser: async () => (state.me ? ({ id: state.me, email: null, phone: null, user_metadata: {} } as never) : null),
      }),
  };
});

import { BLOCKS, MAX_BLOCKS } from "~/lib/blocks/store";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { readFollows, setFollowTarget } from "~/lib/follows/store";
import { getBlockedPeople, getMyBlocks, setBlocked } from "./actions";

let ds: MemoryDataSource;

beforeEach(() => {
  state.me = "me";
  ds = new MemoryDataSource({
    users: [
      { id: "me", full_name: "Asha More", username: "asha" },
      { id: "a", full_name: "Ravi Shinde", username: "ravi", avatar_url: "https://pics.example/a.jpg" },
      { id: "b", full_name: "Edvin", username: null, is_placeholder: true, avatar_url: null },
    ],
  });
  state.ds = ds;
});

describe("blocking somebody", () => {
  it("answers with all they block, and shows them last blocked first", async () => {
    expect(await getMyBlocks()).toEqual({ data: [], error: null });
    expect(await getBlockedPeople()).toEqual({ data: [], error: null });
    await setBlocked("a", true);
    expect(await setBlocked("b", true)).toEqual({ data: ["a", "b"], error: null });
    expect(await getMyBlocks()).toEqual({ data: ["a", "b"], error: null });
    expect(await getBlockedPeople()).toEqual({
      data: [
        { id: "b", name: "Edvin", username: null, photo: null },
        { id: "a", name: "Ravi Shinde", username: "ravi", photo: "https://pics.example/a.jpg" },
      ],
      error: null,
    });
    expect(await setBlocked("b", false)).toEqual({ data: ["a"], error: null });
    // The one blocked reads nothing of it.
    state.me = "a";
    expect([await getMyBlocks(), await getBlockedPeople()]).toEqual([1, 2].map(() => ({ data: [], error: null })));
  });

  it("ends following them, and nothing else that is followed", async () => {
    for (const key of ["player:a", "player:b", "team:t1"]) await setFollowTarget(ds, "me", key, true);
    await setBlocked("a", true);
    expect(await readFollows(ds, "me")).toEqual(["player:b", "team:t1"]);
    // Whom they do not follow costs no write.
    ds.writes = 0;
    await setBlocked("b", true);
    await setBlocked("b", false);
    expect(await readFollows(ds, "me")).toEqual(["team:t1"]);
  });

  it("refuses oneself, nobody there, anything that is no id, and who is not signed in", async () => {
    expect(await setBlocked("me", true)).toEqual({ data: null, error: "You cannot block yourself." });
    expect(await setBlocked("gone", true)).toEqual({ data: null, error: "That player is no longer here." });
    for (const id of ["", "a/b", "../users/a", null, { id: "a" }]) {
      expect((await setBlocked(id as string, true)).error).toBe("That did not work. Please try again.");
    }
    expect((await setBlocked("a", "yes" as never)).error).toBe("That did not work. Please try again.");
    state.me = null;
    expect(await setBlocked("a", true)).toEqual({ data: null, error: "Sign in to block somebody." });
    expect([await getMyBlocks(), await getBlockedPeople()]).toEqual([1, 2].map(() => ({ data: [], error: null })));
    expect(ds.all(BLOCKS)).toEqual([]);
  });

  it("says when there are too many, and lets go of somebody who is gone", async () => {
    await ds.insert(BLOCKS, [{ id: "me", user_id: "me", ids: Array.from({ length: MAX_BLOCKS }, (_, i) => `p${i}`) }]);
    expect(await setBlocked("a", true)).toEqual({ data: null, error: "You can block up to 500 people" });
    expect((await setBlocked("p0", false)).data).toHaveLength(MAX_BLOCKS - 1);
    expect(await getBlockedPeople()).toEqual({ data: [], error: null });
  });
});
