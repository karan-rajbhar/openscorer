import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (page: string) => {
    throw new Error(page);
  },
}));
// As the app's request does: it is told where the site would go next.
vi.mock("~/app/teams/actions", async (original) => {
  const site = await original<typeof import("~/app/teams/actions")>();
  return { ...site, createTeam: (form: FormData) => site.createTeam(form).catch((page: Error) => ({ redirect: page.message })) };
});
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { serializableFirestore } from "~/test/serializable-firestore";
import { correctTeam, makeTeam } from "../../../mobile/src/teams/make-team";

const REQUEST = "1766000000000_ab12cd3";
let ds: MemoryDataSource;

beforeEach(() => {
  ds = new MemoryDataSource({ users: [{ id: "me", full_name: "Asha Rao" }], clubs: [{ id: "club", name: "Riverside CC", owner_id: "me" }] });
  Object.assign(ds, { firestore: serializableFirestore(ds) });
  state.client = serverClientFor({ ds, db: null, getUser: async () => ({ id: "me", email: null, phone: null, user_metadata: {} }) as AppUser });
});

it("makes a team in its colours at the first try", async () => {
  await makeTeam({ name: "Hawks", primary: "#dc2626", secondary: "#facc15" }, REQUEST);
  await makeTeam({ name: "Plain" }, "1766000000001_ab12cd3");
  expect(ds.all("teams").map((t) => [t.name, t.primary_color, t.secondary_color])).toEqual([["Hawks", "#dc2626", "#facc15"], ["Plain", null, null]]);
});

describe.each([true, false])("a new team, asked for again with another answer to whether one plays in it (now: %s)", (playing) => {
  const now = { name: "Hawks", clubId: "club", playing, primary: "#dc2626", secondary: null };
  const before = { name: "Hawk", clubId: null, playing: !playing, primary: "#2563eb", secondary: "#facc15" };

  it.each([true, false])("has the last answer, whether the first try arrived (%s) or not", async (arrived) => {
    if (arrived) await makeTeam(before, REQUEST);
    const id = (await makeTeam(now, REQUEST)).redirect!.split("/")[2]!;
    expect(await correctTeam(id, now, "me")).toBeNull();
    expect(ds.all("teams")).toMatchObject([{ id, name: "Hawks", club_id: "club", captain_id: playing ? "me" : null, primary_color: "#dc2626", secondary_color: null }]);
    expect(ds.all("team_players")).toMatchObject(playing ? [{ team_id: id, user_id: "me", role_in_team: "captain" }] : []);
  });
});
