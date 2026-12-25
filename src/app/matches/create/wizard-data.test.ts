import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { fetchMatchBefore, type WizardClient } from "./wizard-data";

it("reads one document for the match a new one goes by, and takes only what is used of it", async () => {
  const ds = new MemoryDataSource({
    matches: [{ id: "m1", team1_id: "a", team2_id: "b", overs_per_innings: 8, venue: "Green Park", innings_summary: [] }],
  });
  const db = serverClientFor({ ds, db: null, getUser: async () => null }) as unknown as WizardClient;
  const before = await fetchMatchBefore(db, "m1");
  expect(ds.billedReads).toBe(1);
  expect(before).toMatchObject({ id: "m1", team1_id: "a", overs_per_innings: 8, venue: "Green Park" });
  expect(before).not.toHaveProperty("innings_summary");
  expect(await fetchMatchBefore(db, "gone")).toBeNull();
});
