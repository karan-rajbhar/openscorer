import { beforeEach, expect, it, vi } from "vitest";

vi.mock("~/app/teams/actions", () => ({ correctPlayerName: vi.fn() }));

import { correctPlayerName } from "~/app/teams/actions";
import { correctName } from "./correct-name";
import { keepMyPlayers, keptMyPlayers, onMyPlayersNoted } from "./my-players";
import { recentPlayers, rememberPlayer } from "./recent-players";

const NOW = Date.parse("2026-12-24T09:00:00.000Z");
const named = () => [recentPlayers(), keptMyPlayers("me")!.players].map((list) => list.map((p) => p.name));

/** Added on this device this morning, misspelt: it offers them for the next side. */
beforeEach(() => {
  localStorage.clear();
  rememberPlayer({ id: "p1", name: "Asah Rao" });
  rememberPlayer({ id: "p2", name: "Bela Iyer" });
  keepMyPlayers("me", ["Asah Rao", "Bela Iyer"].map((name, i) => ({ id: `p${i + 1}`, name, username: null, teams: 1, latest: ["Lions"] })), NOW);
});

it("offers a player by the corrected name from then on, in the place they had", async () => {
  const heard = vi.fn();
  const stop = onMyPlayersNoted(heard);
  vi.mocked(correctPlayerName).mockResolvedValue({ error: null, name: "Asha Rao" });
  expect(await correctName("t1", "p1", "Asha Rao 98765 43210")).toEqual({ error: null, name: "Asha Rao" });
  stop();
  expect(correctPlayerName).toHaveBeenCalledWith("t1", "p1", "Asha Rao 98765 43210");
  // As the server kept it, without the number.
  expect(named()).toEqual([["Bela Iyer", "Asha Rao"], ["Asha Rao", "Bela Iyer"]]);
  expect(keptMyPlayers("me")!.at).toBe(NOW);
  expect(heard).toHaveBeenCalledTimes(1);
});

it("leaves them as they are when it was not saved", async () => {
  vi.mocked(correctPlayerName).mockResolvedValue({ error: "Enter at least 2 characters" });
  expect(await correctName("t1", "p1", "A")).toEqual({ error: "Enter at least 2 characters" });
  expect(named()).toEqual([["Bela Iyer", "Asah Rao"], ["Asah Rao", "Bela Iyer"]]);
});
