import { beforeEach, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  addExistingPlayersQuick: vi.fn(),
  createPlayerQuick: vi.fn(),
  createPlayersQuick: vi.fn(),
}));
vi.mock("~/app/teams/actions", () => actions);

import { ADD_PLAYERS_MAX } from "~/lib/firebase/rpc/profiles";
import { intoTeam } from "./into-team";

/** A list goes into a team by the teams' own actions, and is answered as an auction answers it. */

const joined = vi.fn();
const lions = intoTeam("lions", joined);
const asha = { user_id: "u1", full_name: "Asha Rao" };

beforeEach(() => vi.clearAllMocks());

it("says who joined, and who was left out and why", async () => {
  actions.addExistingPlayersQuick.mockResolvedValue({
    data: { added: [asha], refused: [{ user_id: "u2", reason: "That player no longer exists" }] },
    error: null,
  });
  expect(await lions.known(["u1", "u2"])).toEqual({
    data: { skipped: [{ id: "u2", reason: "That player no longer exists" }] },
    error: null,
  });
  expect(actions.addExistingPlayersQuick).toHaveBeenCalledWith("lions", ["u1", "u2"]);

  const held = [{ name: "Ravi Kumar", reason: "Ravi Kumar is already in the team" }];
  actions.createPlayersQuick.mockResolvedValue({ data: { added: [asha], held }, error: null });
  expect(await lions.fresh(["Asha Rao", "Ravi Kumar"], "request-1")).toEqual({
    data: { held },
    error: null,
  });
  expect(actions.createPlayersQuick).toHaveBeenCalledWith("lions", ["Asha Rao", "Ravi Kumar"], "request-1");

  actions.createPlayerQuick.mockResolvedValue({ data: asha, error: null });
  expect((await lions.apart("Asha Rao", "request-2")).error).toBeNull();
  expect(actions.createPlayerQuick).toHaveBeenCalledWith("lions", "Asha Rao", null, "request-2");

  expect(joined.mock.calls).toEqual(Array.from({ length: 3 }, () => [[{ id: "u1", name: "Asha Rao" }]]));
});

it("passes on why nobody was added", async () => {
  const no = { data: null, error: "Team no longer exists" };
  for (const action of Object.values(actions)) action.mockResolvedValue(no);
  expect(await lions.known(["u1"])).toEqual(no);
  expect(await lions.fresh(["Asha Rao"], "request-1")).toEqual(no);
  expect(await lions.apart("Asha Rao", "request-2")).toEqual(no);
  expect(joined).not.toHaveBeenCalled();
});

it("sends no more known ones at once than the server takes", () => {
  expect(lions.atOnce).toBe(ADD_PLAYERS_MAX);
});
