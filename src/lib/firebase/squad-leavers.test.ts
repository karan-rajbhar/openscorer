import { beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryDataSource } from "./datasource";
import { derivedFieldsDataSource } from "./derived-fields";
import { SQUAD_LEAVERS } from "./squad-leavers";

const NOW = "2026-12-20T10:00:00.000Z";

const squads = () => {
  const ds = new MemoryDataSource({
    teams: [{ id: "t1", name: "Lions" }],
    users: ["p1", "p2"].map((id) => ({ id, full_name: id })),
    team_players: [{ id: "row", team_id: "t1", user_id: "p1", jersey_number: 7 }],
  });
  return { ds, squad: derivedFieldsDataSource(ds) };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW) });
  return () => vi.useRealTimers();
});

describe("who left a squad", () => {
  const LEFT = [{ id: "t1_p1", team_id: "t1", user_id: "p1", left_at: NOW }];

  it("is noted before they are out of it", async () => {
    const { ds, squad } = squads();
    const out = vi.spyOn(ds, "delete").mockImplementation(async () => {
      expect(ds.all(SQUAD_LEAVERS)).toEqual(LEFT);
    });
    await squad.delete("team_players", "row");
    expect(out).toHaveBeenCalledWith("team_players", "row");
  });

  it("is nobody when a squad's row changes, or somebody joins", async () => {
    const { ds, squad } = squads();
    await squad.update("team_players", "row", { jersey_number: 8 });
    // The same person by another id.
    await squad.update("team_players", "row", { user_id: "p3" });
    await squad.insert("team_players", [{ id: "more", team_id: "t1", user_id: "p2" }]);
    await squad.delete("users", "p2");
    await squad.delete("team_players", "none");
    expect(ds.all(SQUAD_LEAVERS)).toEqual([]);
  });
});
