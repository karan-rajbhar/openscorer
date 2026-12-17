import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyPlayer } from "~/lib/my-players";

const addExistingPlayersQuick = vi.fn();
const addExistingPlayerQuick = vi.fn();
const createPlayerQuick = vi.fn();
vi.mock("../../teams/actions", () => ({
  addExistingPlayersQuick: (...a: unknown[]) => addExistingPlayersQuick(...a),
  addExistingPlayerQuick: (...a: unknown[]) => addExistingPlayerQuick(...a),
  createPlayerQuick: (...a: unknown[]) => createPlayerQuick(...a),
}));
const lookUpPlayers = vi.fn();
vi.mock("~/lib/player-lookup", () => ({
  lookUpPlayers: (...a: unknown[]) => lookUpPlayers(...a),
}));

import { QuickPlayers } from "./quick-players";

const mine = (id: string, name: string, teams: number): MyPlayer => ({
  id,
  name,
  username: null,
  teams,
  latest: ["Sunday A"],
});
const REGULARS = [
  mine("r", "Rahul Patil", 12),
  mine("s", "Sagar More", 8),
  mine("a", "Amit Kale", 6),
  mine("o", "Omkar Patil", 5), // on the other side today
  mine("h", "Here Already", 4), // in this squad
];

function open(props: Partial<Parameters<typeof QuickPlayers>[0]> = {}) {
  const onAdded = vi.fn();
  render(
    <QuickPlayers
      teamId="t1"
      teamName="Vinayak 11"
      playerCount={1}
      existingIds={["h"]}
      elsewhereIds={["o"]}
      regulars={REGULARS}
      onAdded={onAdded}
      {...props}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Add players to Vinayak 11" }),
  );
  return onAdded;
}
const row = (name: RegExp) => screen.getByRole("button", { name });
const type = (value: string) =>
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });

describe("QuickPlayers: a side ticked off the user's own players", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
  });

  it("lists the regulars who can still join, and adds everyone ticked in one request", async () => {
    addExistingPlayersQuick.mockResolvedValue({
      data: {
        added: [
          { user_id: "r", full_name: "Rahul Patil" },
          { user_id: "a", full_name: "Amit Kale" },
        ],
        refused: [],
      },
      error: null,
    });
    const onAdded = open();
    const list = screen.getByRole("group", { name: "Your players" });
    // Not the one in the squad already, nor the one on the other side.
    expect(
      Array.from(list.querySelectorAll("button")).map((b) => b.textContent),
    ).toEqual([
      "Rahul PatilIn 12 of your teams",
      "Sagar MoreIn 8 of your teams",
      "Amit KaleIn 6 of your teams",
    ]);
    expect(screen.queryByRole("button", { name: /^Add \d/ })).toBeNull();

    fireEvent.click(row(/Rahul Patil/));
    fireEvent.click(row(/Sagar More/));
    fireEvent.click(row(/Amit Kale/));
    fireEvent.click(row(/Sagar More/)); // not playing after all
    expect(row(/Rahul Patil/)).toHaveAttribute("aria-pressed", "true");
    expect(row(/Sagar More/)).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(
      screen.getByRole("button", { name: "Add 2 players to Vinayak 11" }),
    );
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(2));
    expect(addExistingPlayersQuick).toHaveBeenCalledTimes(1);
    expect(addExistingPlayersQuick).toHaveBeenCalledWith("t1", ["r", "a"]);
    expect(onAdded.mock.calls.map((c) => c[0])).toEqual([
      { id: "r" },
      { id: "a" },
    ]);
    // Those added leave the list; the rest can still be ticked.
    expect(screen.queryByRole("button", { name: /^Rahul Patil/ })).toBeNull();
    expect(row(/Sagar More/)).toBeInTheDocument();
    expect(
      screen.getByText(/Added: Rahul Patil, Amit Kale\./),
    ).toBeInTheDocument();
    expect(addExistingPlayerQuick).not.toHaveBeenCalled();
  });

  it("narrows the list as a name is typed, and goes back to all of it after a tick", () => {
    open();
    type("sag");
    const list = screen.getByRole("group", { name: "Your players" });
    expect(list.querySelectorAll("button")).toHaveLength(1);
    fireEvent.click(row(/Sagar More/));
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(
      screen
        .getByRole("group", { name: "Your players" })
        .querySelectorAll("button"),
    ).toHaveLength(3);
    expect(row(/Sagar More/)).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Add 1 player to Vinayak 11" }),
    ).toBeInTheDocument();
  });

  it("counts only those who can still join: one put on the other side meanwhile is not added here too", async () => {
    addExistingPlayersQuick.mockResolvedValue({
      data: {
        added: [{ user_id: "r", full_name: "Rahul Patil" }],
        refused: [],
      },
      error: null,
    });
    const props = {
      teamId: "t1",
      teamName: "Vinayak 11",
      playerCount: 1,
      existingIds: ["h"],
      regulars: REGULARS,
      onAdded: vi.fn(),
    };
    const view = render(<QuickPlayers {...props} elsewhereIds={["o"]} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Add players to Vinayak 11" }),
    );
    fireEvent.click(row(/Rahul Patil/));
    fireEvent.click(row(/Sagar More/));
    expect(
      screen.getByRole("button", { name: "Add 2 players to Vinayak 11" }),
    ).toBeInTheDocument();
    // Sagar is added to the other side from its own box.
    view.rerender(<QuickPlayers {...props} elsewhereIds={["o", "s"]} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Add 1 player to Vinayak 11" }),
    );
    await waitFor(() =>
      expect(addExistingPlayersQuick).toHaveBeenCalledWith("t1", ["r"]),
    );
  });

  it("does not make a new player on Enter while a regular has that name", async () => {
    open();
    type("Sagar More");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await new Promise((r) => setTimeout(r, 10));
    expect(createPlayerQuick).not.toHaveBeenCalled();
    // A different person of that name is still one deliberate tap away.
    expect(
      screen.getByRole("button", { name: /Add .Sagar More. as a new player/ }),
    ).toBeInTheDocument();
  });

  it("says who could not be added and why, and adds the rest", async () => {
    addExistingPlayersQuick.mockResolvedValue({
      data: {
        added: [{ user_id: "r", full_name: "Rahul Patil" }],
        refused: [
          {
            user_id: "s",
            reason: "Only an admin of a team this player is in can add them",
          },
        ],
      },
      error: null,
    });
    const onAdded = open();
    fireEvent.click(row(/Rahul Patil/));
    fireEvent.click(row(/Sagar More/));
    fireEvent.click(
      screen.getByRole("button", { name: "Add 2 players to Vinayak 11" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sagar More could not be added: Only an admin of a team this player is in can add them",
    );
    expect(onAdded).toHaveBeenCalledTimes(1);
  });

  it("keeps the ticks when the request gets no answer, to try again", async () => {
    addExistingPlayersQuick.mockRejectedValue(new TypeError("Failed to fetch"));
    const onAdded = open();
    fireEvent.click(row(/Rahul Patil/));
    fireEvent.click(
      screen.getByRole("button", { name: "Add 1 player to Vinayak 11" }),
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onAdded).not.toHaveBeenCalled();
    expect(row(/Rahul Patil/)).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Add 1 player to Vinayak 11" }),
    ).toBeEnabled();
  });

  it("is the box as before for someone with no players of their own yet", () => {
    open({ regulars: [] });
    expect(screen.queryByRole("group", { name: "Your players" })).toBeNull();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});
