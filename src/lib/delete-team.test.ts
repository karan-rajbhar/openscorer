import { beforeEach, expect, it, vi } from "vitest";

vi.mock("~/app/teams/actions", () => ({ deleteTeam: vi.fn() }));

import { deleteTeam } from "~/app/teams/actions";
import { deleteTeamHere } from "./delete-team";
import { keepMyPlayers, keptMyPlayers } from "./my-players";
import { recentPlayers, rememberPlayer } from "./recent-players";

const offered = () => [recentPlayers(), keptMyPlayers("me")!.players].map((list) => list.map((p) => p.id));

/** The team was made twice, so the same name was typed twice: this device offers both for the next side. */
beforeEach(() => {
  localStorage.clear();
  const players = ["p1", "p2"].map((id) => ({ id, name: "Asha Rao" }));
  players.forEach(rememberPlayer);
  keepMyPlayers("me", players.map((p) => ({ ...p, username: null, teams: 1, latest: ["Lions"] })));
});

it("offers whoever went with the team no more", async () => {
  vi.mocked(deleteTeam).mockResolvedValue({ error: null, gone: ["p2"] });
  expect(await deleteTeamHere("t2")).toEqual({ error: null, gone: ["p2"] });
  expect(deleteTeam).toHaveBeenCalledWith("t2");
  expect(offered()).toEqual([["p1"], ["p1"]]);
});

it("offers them as before when the team stays", async () => {
  vi.mocked(deleteTeam).mockResolvedValue({ error: "It is in 1 match. A team that has played stays." });
  expect((await deleteTeamHere("t2")).error).toContain("stays");
  expect(offered()).toEqual([["p2", "p1"], ["p1", "p2"]]);
});
