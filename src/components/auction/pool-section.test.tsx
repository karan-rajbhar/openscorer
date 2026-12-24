import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  addAuctionPlayers: vi.fn(),
  addNewAuctionPlayer: vi.fn(),
  addNewAuctionPlayers: vi.fn(),
  getAuctionPoolCandidates: vi.fn(),
  mergeAuctionPlayer: vi.fn(),
  placeAuctionPlayer: vi.fn(),
  refreshAuctionFigures: vi.fn(),
  removeAuctionPlayer: vi.fn(),
  unplaceAuctionPlayer: vi.fn(),
  updateAuctionPlayer: vi.fn(),
}));
vi.mock("~/app/tournaments/auction-actions", () => actions);
const lookUpPlayers = vi.fn();
vi.mock("~/lib/player-lookup", () => ({
  lookUpPlayers: (...args: unknown[]) => lookUpPlayers(...args),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

import { toast } from "sonner";
import { summarise } from "~/lib/auction/summary";
import {
  auctionData,
  lot,
  player,
  sale,
  T,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { PoolSection } from "./pool-section";

function show(options: FixtureOptions = {}) {
  const data = auctionData({ status: "setup", ...options });
  return render(
    <PoolSection
      tournamentId={T}
      clubId="club-1"
      auction={data.auction!}
      pool={data.pool}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
    />,
  );
}

const ok = <V,>(data: V) => ({ data, error: null });
const no = (error: string) => ({ data: null, error });

/** Opens a player's dialog from the list. */
const edit = (name: string) =>
  fireEvent.click(
    screen.getByRole("button", { name: `${name}: category, price and more` }),
  );

async function search(name: string) {
  fireEvent.click(screen.getByRole("button", { name: "Add players" }));
  fireEvent.change(screen.getByLabelText("Search players"), {
    target: { value: name },
  });
}

/** The new-player button, once the search has answered (it waits for it). */
async function newPlayerButton(name: string | RegExp) {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toHaveProperty("disabled", false));
  return button;
}

beforeEach(() => {
  vi.clearAllMocks();
  lookUpPlayers.mockResolvedValue({ players: [], more: false });
  actions.addAuctionPlayers.mockResolvedValue(ok({ added: 1, skipped: [] }));
  actions.addNewAuctionPlayer.mockResolvedValue(ok({ added: 1, skipped: [] }));
});

describe("the pool", () => {
  it("lists every player once, with where they stand", () => {
    show({ sales: [sale("p4", "Dev Patel", "ta", 500)] });
    expect(screen.getByRole("heading", { name: /Players\s*4/ })).toBeTruthy();
    const row = screen.getByRole("button", {
      name: "Dev Patel: category, price and more",
    });
    expect(row.textContent).toMatch(/LIO · 500 pts/);
    expect(
      screen.getByRole("button", { name: "Asha Rao: category, price and more" })
        .textContent,
    ).toMatch(/200 pts/);
  });

  it("leaves the category of a player who is in a team or on the block", async () => {
    actions.updateAuctionPlayer.mockResolvedValue(ok(true));
    show({
      status: "live",
      rules: {
        categories: [
          { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 },
        ],
      },
      sales: [sale("p4", "Dev Patel", "ta", 500)],
      lot: lot(),
    });
    const open = (name: string) =>
      fireEvent.click(
        screen.getByRole("button", { name: `${name}: category, price and more` }),
      );
    const category = () => screen.getByRole("combobox", { name: "Category" });

    open("Asha Rao");
    expect(category()).toHaveProperty("disabled", true);
    expect(category()).toHaveAccessibleDescription("On the block, so it stays");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    open("Bala Iyer");
    expect(category()).toHaveProperty("disabled", false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    open("Dev Patel");
    expect(category()).toHaveProperty("disabled", true);
    expect(category()).toHaveAccessibleDescription(
      "Already in a team, so it stays",
    );
  });

  it("adds a player found on OpenScorer, looking among the club first", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "u9", name: "Ravi Kumar", matches: 12 }],
      more: false,
    });
    show();
    await search("Ravi");
    fireEvent.click(await screen.findByRole("button", { name: /Ravi Kumar/ }));
    await waitFor(() =>
      expect(actions.addAuctionPlayers).toHaveBeenCalledWith(T, ["u9"]),
    );
    expect(lookUpPlayers).toHaveBeenCalledWith("Ravi", { clubId: "club-1" });
    expect(toast.success).toHaveBeenCalledWith("1 player added to the pool");
  });

  it("marks someone found who is already in the pool", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "p1", name: "Asha Rao" }],
      more: false,
    });
    show();
    await search("Asha");
    const found = await screen.findByText("Already in the pool");
    expect(found.closest("button")).toHaveProperty("disabled", true);
  });
});

describe("a player whom the server does not let go", () => {
  it.each([
    ["Dev Patel", "Take out of the team", actions.unplaceAuctionPlayer],
    ["Asha Rao", "Remove from the pool", actions.removeAuctionPlayer],
  ])("%s: “%s” leaves the dialog open", async (name, button, action) => {
    action.mockResolvedValueOnce(no("The auction has started"));
    show({ sales: [sale("p4", "Dev Patel", "ta", 500)] });
    edit(name);
    fireEvent.click(screen.getByRole("button", { name: button }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("The auction has started"),
    );
    const again = await screen.findByRole("button", { name: button });
    await waitFor(() => expect(again).toBeEnabled());
    action.mockResolvedValueOnce(ok(true));
    fireEvent.click(again);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("a whole club at once", () => {
  const members = Array.from({ length: 150 }, (_, i) => ({
    id: `m${i}`,
    name: `Someone Number${i}`,
  }));
  const addClub = () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Add players" }));
    fireEvent.click(screen.getByRole("button", { name: "The club's members" }));
  };

  it("says nothing of the pool when it could not be reached", async () => {
    actions.getAuctionPoolCandidates.mockResolvedValue(ok(members));
    actions.addAuctionPlayers.mockResolvedValue(no("Something went wrong"));
    addClub();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Something went wrong"),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Search players")).toBeEnabled(),
    );
    expect(actions.addAuctionPlayers).toHaveBeenCalledTimes(1);
    expect(toast.message).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("says how many are missing when a later part of it fails", async () => {
    actions.getAuctionPoolCandidates.mockResolvedValue(ok(members));
    actions.addAuctionPlayers
      .mockResolvedValueOnce(ok({ added: 100, skipped: [] }))
      .mockResolvedValueOnce(no("Something went wrong"));
    addClub();
    await waitFor(() =>
      expect(toast.message).toHaveBeenCalledWith(
        "100 of 150 are in the pool. Tap the same button again for the rest",
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("someone not on OpenScorer yet", () => {
  it("is added as a new player once the search has answered", async () => {
    show();
    await search("Rahul Sharma");
    fireEvent.click(
      await newPlayerButton("Add “Rahul Sharma” as a new player"),
    );
    await waitFor(() => expect(actions.addNewAuctionPlayer).toHaveBeenCalled());
    const [id, name, request] = actions.addNewAuctionPlayer.mock.calls[0]!;
    expect([id, name]).toEqual([T, "Rahul Sharma"]);
    expect(request).toMatch(/^[\w-]{8,64}$/);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Rahul Sharma added to the pool as a new player",
      ),
    );
  });

  it("takes a second, deliberate tap when the name is already someone's", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "u9", name: "Rahul Sharma", matches: 4 }],
      more: false,
    });
    show();
    await search("Rahul Sharma");
    fireEvent.click(
      await newPlayerButton("Add “Rahul Sharma” as a new player"),
    );
    // Asked first: the person found may be who is meant.
    expect(actions.addNewAuctionPlayer).not.toHaveBeenCalled();
    fireEvent.click(await newPlayerButton("Yes, add a second “Rahul Sharma”"));
    await waitFor(() => expect(actions.addNewAuctionPlayer).toHaveBeenCalled());
  });

  it("sends a second try of the same name as the same request", async () => {
    actions.addNewAuctionPlayer
      .mockResolvedValueOnce({ data: null, error: "Something went wrong" })
      .mockResolvedValue(ok({ added: 1, skipped: [] }));
    show();
    await search("Rahul Sharma");
    const add = await newPlayerButton("Add “Rahul Sharma” as a new player");
    fireEvent.click(add);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Something went wrong"),
    );
    await waitFor(() => expect(add).toHaveProperty("disabled", false));
    fireEvent.click(add);
    await waitFor(() =>
      expect(actions.addNewAuctionPlayer).toHaveBeenCalledTimes(2),
    );
    const [first, second] = actions.addNewAuctionPlayer.mock.calls;
    expect(second![2]).toBe(first![2]);
  });

  it("is a new request when the same name is added again later", async () => {
    // Added, taken out of the pool, typed again: a second, separate
    // addition, not the first one sent twice.
    show();
    await search("Rahul Sharma");
    fireEvent.click(
      await newPlayerButton("Add “Rahul Sharma” as a new player"),
    );
    await waitFor(() =>
      expect(actions.addNewAuctionPlayer).toHaveBeenCalledTimes(1),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Search players")).toHaveProperty(
        "value",
        "",
      ),
    );
    fireEvent.change(screen.getByLabelText("Search players"), {
      target: { value: "Rahul Sharma" },
    });
    fireEvent.click(
      await newPlayerButton("Add “Rahul Sharma” as a new player"),
    );
    await waitFor(() =>
      expect(actions.addNewAuctionPlayer).toHaveBeenCalledTimes(2),
    );
    const [first, second] = actions.addNewAuctionPlayer.mock.calls;
    expect(second![2]).not.toBe(first![2]);
  });

  it("is never offered for an @username", async () => {
    show();
    await search("@rahul");
    await waitFor(() => expect(lookUpPlayers).toHaveBeenCalled());
    expect(
      screen.queryByRole("button", { name: /as a new player/ }),
    ).toBeNull();
  });
});

describe("a pasted list of new names", () => {
  async function paste(text: string) {
    fireEvent.click(screen.getByRole("button", { name: "Add players" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Paste a list of names" }),
    );
    fireEvent.change(
      screen.getByLabelText("New players, one name on each line"),
      { target: { value: text } },
    );
  }

  it("adds the names as they were sent in a chat, numbering dropped", async () => {
    actions.addNewAuctionPlayers.mockResolvedValue(
      ok({ added: ["Imran Qureshi", "Sandeep Patil"], held: [] }),
    );
    show();
    await paste("1. Imran Qureshi\n2. Sandeep Patil\n");
    fireEvent.click(screen.getByRole("button", { name: "Add 2 new players" }));
    await waitFor(() =>
      expect(actions.addNewAuctionPlayers).toHaveBeenCalledWith(T, [
        "Imran Qureshi",
        "Sandeep Patil",
      ]),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "2 new players added to the pool",
      ),
    );
  });

  it("lists a name held back with why, and looks it up on a tap", async () => {
    actions.addNewAuctionPlayers.mockResolvedValue(
      ok({
        added: ["Imran Qureshi"],
        held: [
          { name: "Ravi Kumar", reason: "Ravi Kumar is already on OpenScorer" },
        ],
      }),
    );
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "u9", name: "Ravi Kumar", matches: 12 }],
      more: false,
    });
    show();
    await paste("Imran Qureshi\nRavi Kumar");
    fireEvent.click(screen.getByRole("button", { name: "Add 2 new players" }));
    const held = await screen.findByRole("group", { name: "Names not added" });
    expect(held.textContent).toMatch(/1 name not added/);
    expect(held.textContent).toMatch(/Ravi Kumar is already on OpenScorer/);
    // A tap decides it like any single name: the search finds who it may be.
    fireEvent.click(screen.getByRole("button", { name: /^Ravi Kumar/ }));
    expect(screen.getByLabelText("Search players")).toHaveProperty(
      "value",
      "Ravi Kumar",
    );
    await waitFor(() =>
      expect(lookUpPlayers).toHaveBeenCalledWith("Ravi Kumar", {
        clubId: "club-1",
      }),
    );
    // Still listed while it is being decided, and can be left out.
    fireEvent.click(
      screen.getByRole("button", { name: "Leave Ravi Kumar out" }),
    );
    expect(screen.queryByRole("group", { name: "Names not added" })).toBeNull();
  });

  it("says so when a pasted name is already in the pool", async () => {
    // Asha Rao is in the pool before the list is sent: she is listed as
    // not added, with why, until the organiser has seen it.
    actions.addNewAuctionPlayers.mockResolvedValue(
      ok({
        added: [],
        held: [{ name: "Asha Rao", reason: "Asha Rao is already in the pool" }],
      }),
    );
    show();
    await paste("Asha Rao");
    fireEvent.click(screen.getByRole("button", { name: "Add 1 new player" }));
    const held = await screen.findByRole("group", { name: "Names not added" });
    expect(held.textContent).toMatch(/Asha Rao is already in the pool/);
    fireEvent.click(screen.getByRole("button", { name: "Leave Asha Rao out" }));
    expect(screen.queryByRole("group", { name: "Names not added" })).toBeNull();
  });

  it("sends a long list in parts, and keeps what was not sent", async () => {
    const names = Array.from({ length: 30 }, (_, i) => `Someone Number${i}`);
    actions.addNewAuctionPlayers
      .mockResolvedValueOnce(ok({ added: names.slice(0, 25), held: [] }))
      .mockResolvedValueOnce({
        data: null,
        error: "Could not check the names",
      });
    show();
    await paste(names.join("\n"));
    fireEvent.click(screen.getByRole("button", { name: "Add 30 new players" }));
    await waitFor(() =>
      expect(actions.addNewAuctionPlayers).toHaveBeenCalledTimes(2),
    );
    expect(actions.addNewAuctionPlayers.mock.calls[0]![1]).toHaveLength(25);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Could not check the names"),
    );
    // The five that were refused are still in the box, to send again.
    await waitFor(() =>
      expect(
        (
          screen.getByLabelText(
            "New players, one name on each line",
          ) as HTMLTextAreaElement
        ).value.split("\n"),
      ).toEqual(names.slice(25)),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "25 new players added to the pool",
    );
  });

  it("takes no more than two hundred names at once", async () => {
    show();
    await paste(
      Array.from({ length: 201 }, (_, i) => `Someone ${i}x`).join("\n"),
    );
    expect(screen.getByText("Paste up to 200 names at a time")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Add 201 new players" }),
    ).toHaveProperty("disabled", true);
  });
});

describe("a player added as new who is on OpenScorer already", () => {
  const fresh = player("n1", "Rahul S", { added_new: true });

  it("is merged into the player found, after saying what happens", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [
        { id: "n1", name: "Rahul S" },
        { id: "u7", name: "Rahul Sharma", matches: 31 },
      ],
      more: false,
    });
    actions.mergeAuctionPlayer.mockResolvedValue(ok({ name: "Rahul Sharma" }));
    show({ more: [fresh] });
    fireEvent.click(
      screen.getByRole("button", { name: "Rahul S: category, price and more" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Already on OpenScorer?" }),
    );
    // Searched under their own name; the new profile is not offered.
    expect(screen.getByLabelText("Search players")).toHaveValue("Rahul S");
    const found = await screen.findByRole("button", {
      name: "Rahul Sharma: merge Rahul S into them",
    });
    expect(
      screen.queryByRole("button", { name: /^Rahul S: merge/ }),
    ).toBeNull();
    fireEvent.click(found);
    expect(screen.getByText(/This cannot be undone/)).toBeTruthy();
    expect(actions.mergeAuctionPlayer).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Merge into Rahul Sharma" }),
    );
    await waitFor(() =>
      expect(actions.mergeAuctionPlayer).toHaveBeenCalledWith(T, "n1", "u7"),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Rahul S is Rahul Sharma from now on",
      ),
    );
  });

  it("is not offered for a player who was on OpenScorer when added", () => {
    show({ more: [fresh] });
    fireEvent.click(
      screen.getByRole("button", {
        name: "Asha Rao: category, price and more",
      }),
    );
    expect(
      screen.queryByRole("button", { name: "Already on OpenScorer?" }),
    ).toBeNull();
  });
});

describe("the players' figures", () => {
  it("are updated from their profiles on a tap", async () => {
    actions.refreshAuctionFigures.mockResolvedValue(ok({ updated: 4 }));
    show();
    fireEvent.click(screen.getByRole("button", { name: "Update figures" }));
    await waitFor(() =>
      expect(actions.refreshAuctionFigures).toHaveBeenCalledWith(T),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("4 players' figures updated"),
    );
  });
});
