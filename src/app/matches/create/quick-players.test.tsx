import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyPlayer } from "~/lib/my-players";

const addExistingPlayersQuick = vi.fn();
const addExistingPlayerQuick = vi.fn();
const createPlayerQuick = vi.fn();
const createPlayersQuick = vi.fn();
vi.mock("../../teams/actions", () => ({
  addExistingPlayersQuick: (...a: unknown[]) => addExistingPlayersQuick(...a),
  addExistingPlayerQuick: (...a: unknown[]) => addExistingPlayerQuick(...a),
  createPlayerQuick: (...a: unknown[]) => createPlayerQuick(...a),
  createPlayersQuick: (...a: unknown[]) => createPlayersQuick(...a),
}));
const lookUpPlayers = vi.fn();
vi.mock("~/lib/player-lookup", () => ({
  lookUpPlayers: (...a: unknown[]) => lookUpPlayers(...a),
}));
// What it lets through and when has its own tests (`use-aim.test.tsx`).
vi.mock("~/components/auction/use-aim", () => ({
  useAim: () => ({ mayGo: () => "go" }),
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
      teamName="Lions 11"
      playerCount={1}
      existingIds={["h"]}
      elsewhereIds={["o"]}
      regulars={REGULARS}
      onAdded={onAdded}
      {...props}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Add players to Lions 11" }),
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
      screen.getByRole("button", { name: "Add 2 players to Lions 11" }),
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

  it("has the name box ready only where there is nobody to tick", () => {
    open();
    expect(screen.getByRole("textbox")).not.toHaveFocus();
    cleanup();
    open({ regulars: [] });
    expect(screen.getByRole("textbox")).toHaveFocus();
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
      screen.getByRole("button", { name: "Add 1 player to Lions 11" }),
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
      teamName: "Lions 11",
      playerCount: 1,
      existingIds: ["h"],
      regulars: REGULARS,
      onAdded: vi.fn(),
    };
    const view = render(<QuickPlayers {...props} elsewhereIds={["o"]} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Add players to Lions 11" }),
    );
    fireEvent.click(row(/Rahul Patil/));
    fireEvent.click(row(/Sagar More/));
    expect(
      screen.getByRole("button", { name: "Add 2 players to Lions 11" }),
    ).toBeInTheDocument();
    // Sagar is added to the other side from its own box.
    view.rerender(<QuickPlayers {...props} elsewhereIds={["o", "s"]} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Add 1 player to Lions 11" }),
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
      screen.getByRole("button", { name: "Add 2 players to Lions 11" }),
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
      screen.getByRole("button", { name: "Add 1 player to Lions 11" }),
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onAdded).not.toHaveBeenCalled();
    expect(row(/Rahul Patil/)).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Add 1 player to Lions 11" }),
    ).toBeEnabled();
  });

  it("is the box as before for someone with no players of their own yet", () => {
    open({ regulars: [] });
    expect(screen.queryByRole("group", { name: "Your players" })).toBeNull();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});

describe("QuickPlayers: nobody added twice by accident", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
    createPlayerQuick.mockResolvedValue({
      data: { user_id: "new", full_name: "New" },
      error: null,
    });
  });

  it("does not add half a name when the typing goes on during the search", async () => {
    let answer: (r: unknown) => void = () => undefined;
    lookUpPlayers.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    open({ regulars: [] });
    type("Sam");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    type("Sampath");
    await act(async () => answer({ players: [], more: false }));
    expect(createPlayerQuick).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue("Sampath");
  });

  it("adds a pasted name without the phone number in it, and clears the box", async () => {
    open({ regulars: [] });
    type("Asha Rao 98765 43210");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await waitFor(() => expect(createPlayerQuick).toHaveBeenCalledWith("t1", "Asha Rao"));
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue(""));
  });

  it("keeps the next name typed while the one before is being added", async () => {
    let done: (r: unknown) => void = () => undefined;
    createPlayerQuick.mockImplementation(
      () => new Promise((resolve) => (done = resolve)),
    );
    open({ regulars: [] });
    type("Sampath");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await waitFor(() => expect(createPlayerQuick).toHaveBeenCalled());
    type("Kiran");
    await act(async () =>
      done({ data: { user_id: "new", full_name: "Sampath" }, error: null }),
    );
    expect(screen.getByRole("textbox")).toHaveValue("Kiran");
  });

  it("says who is in the squad already, and asks before a second one", async () => {
    open({
      regulars: [],
      teammates: [{ id: "h", name: "Here Already", teams: ["Lions 11"] }],
    });
    type("Here Already");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(row(/Here Already: Already in Lions 11/)).toBeDisabled();
    fireEvent.click(row(/Add .Here Already. as a new player/));
    expect(
      screen.getByRole("group", { name: "Is this Here Already?" }),
    ).toBeInTheDocument();
    expect(createPlayerQuick).not.toHaveBeenCalled();
    fireEvent.click(row(/Yes, it is them/));
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(createPlayerQuick).not.toHaveBeenCalled();
  });

  it("knows a squad player only the search can name", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "h", name: "Here Already", username: null }],
      more: false,
    });
    open({ regulars: [] });
    type("Here Already");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(
      await screen.findByRole("button", {
        name: /Here Already: Already in Lions 11/,
      }),
    ).toBeDisabled();
    expect(createPlayerQuick).not.toHaveBeenCalled();
  });
});

describe("QuickPlayers: a side filled from a pasted list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
  });

  it("knows who is in the team, and the match counts each of them once", async () => {
    createPlayersQuick.mockResolvedValue({
      data: {
        added: [
          { user_id: "b", full_name: "Bala Iyer" },
          // Put in by somebody else, since their name was looked up.
          { user_id: "a", full_name: "Amit Kale" },
        ],
        held: [],
      },
      error: null,
    });
    const onAdded = open({ existingIds: ["h", "a"] });
    fireEvent.click(row(/^Paste a list of names$/));
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: "Here Already\nBala Iyer\nAmit" },
    });
    fireEvent.click(row(/^Check 3 names$/));
    expect(
      await screen.findByText("Already in the team: Here Already"),
    ).toBeInTheDocument();
    fireEvent.click(row(/^Decide 1 name$/));
    fireEvent.click(row(/^Leave them out$/));
    fireEvent.click(row(/^Add 1 player$/));
    await screen.findByText(/Added: Bala Iyer\. /);
    expect(onAdded.mock.calls).toEqual([[{ id: "b" }]]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("means the user's own player of a name, and asks where they are on the other side", async () => {
    lookUpPlayers.mockImplementation(async (name: string) => ({
      players: [{ id: "somebody", name }],
      more: false,
    }));
    open();
    fireEvent.click(row(/^Paste a list of names$/));
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: "Rahul Patil\nOmkar Patil" },
    });
    fireEvent.click(row(/^Check 2 names$/));
    expect(
      await screen.findByText("1 on OpenScorer · 1 to decide"),
    ).toBeInTheDocument();
    expect(row(/^Rahul Patil In 12 of your teams/)).toBeInTheDocument();
    expect(row(/^Omkar Patil Is this Omkar Patil\?/)).toBeInTheDocument();
    expect(lookUpPlayers.mock.calls.map(([name]) => name as string)).toEqual([
      "Omkar Patil",
    ]);
  });
});
