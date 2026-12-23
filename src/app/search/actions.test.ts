// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { searchFieldsOf } from "~/lib/firebase/derive.mjs";
import { serverClientFor } from "~/lib/firebase/server-client";
import { globalSearch } from "./actions";

const club = (id: string, name: string, is_public: boolean | null) => ({
  id,
  name,
  is_public,
  ...searchFieldsOf("clubs", { name }),
});

describe("the site's search", () => {
  it("leaves out a private club, which only its members see", async () => {
    state.client = serverClientFor({
      ds: new MemoryDataSource({
        clubs: [
          club("open", "Riverside CC", true),
          club("quiet", "Riverside Juniors", false),
          // An older one, which does not say.
          club("old", "Riverside Old Boys", null),
        ],
        matches: [],
        teams: [],
        tournaments: [],
        users: [],
      }),
      db: null,
      getUser: async () => null,
    });
    const { clubs } = await globalSearch("riverside");
    expect(clubs.map((c) => c.id)).toEqual(["open", "old"]);
  });
});
