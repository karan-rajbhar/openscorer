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
// What it lets through and when has its own tests (`use-aim.test.tsx`).
const aim = vi.hoisted(() => ({ mayGo: vi.fn(() => "go") }));
vi.mock("./use-aim", () => ({ useAim: () => aim }));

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

function section(options: FixtureOptions = {}) {
  const data = auctionData({ status: "setup", ...options });
  return (
    <PoolSection
      tournamentId={T}
      clubId="club-1"
      auction={data.auction!}
      pool={data.pool}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
    />
  );
}
const show = (options: FixtureOptions = {}) => render(section(options));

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
  localStorage.clear();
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

  it("takes no price of their own that no team can pay", () => {
    show();
    edit("Asha Rao");
    const price = screen.getByLabelText(/^Base price of their own/);
    fireEvent.change(price, { target: { value: "12000" } });
    expect(
      screen.getByText("Nobody could bid: a team has 10,000 pts to spend"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(price, { target: { value: "10000" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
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

describe("one player", () => {
  const rules = {
    categories: [
      { id: "m", name: "Marquee", base_price: 900, max_per_team: null },
      { id: "j", name: "Juniors", base_price: 100, max_per_team: null },
    ],
  };
  const esha = (over = {}) =>
    player("p5", "Esha Nair", { category_id: "m", base_price: 700, ...over });
  const remove = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "Remove from the pool" }),
    );
  /** Taps Undo on the toast that came last. */
  const undo = (kind: "success" | "error") => {
    const [, options] = vi.mocked(toast[kind]).mock.calls.at(-1)!;
    const { label, onClick } = options!.action as {
      label: string;
      onClick: () => void;
    };
    expect(label).toBe("Undo");
    onClick();
  };

  it("is taken out by one tap, and Undo puts them back as they were", async () => {
    actions.removeAuctionPlayer.mockResolvedValue(ok(true));
    actions.updateAuctionPlayer.mockResolvedValue(ok(true));
    show({ rules, more: [esha()] });
    edit("Esha Nair");
    remove();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Esha Nair is out of the pool",
        expect.anything(),
      ),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    undo("success");
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Esha Nair is back in the pool",
      ),
    );
    expect(actions.addAuctionPlayers).toHaveBeenCalledWith(T, ["p5"]);
    // Added again they have no category and no price of their own.
    expect(actions.updateAuctionPlayer).toHaveBeenCalledWith(T, "p5", {
      category_id: "m",
      base_price: 700,
    });
  });

  it("can still be put back when Undo did not get through", async () => {
    actions.removeAuctionPlayer.mockResolvedValue(ok(true));
    actions.updateAuctionPlayer
      .mockRejectedValueOnce(new Error("no line"))
      .mockResolvedValue(ok(true));
    show({ rules, more: [esha()] });
    edit("Esha Nair");
    remove();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    undo("success");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    undo("error");
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Esha Nair is back in the pool",
      ),
    );
    expect(actions.updateAuctionPlayer).toHaveBeenCalledTimes(2);
  });

  it("is asked about first when the auction added them as new", async () => {
    // The mark that they are new cannot be given back.
    actions.removeAuctionPlayer.mockResolvedValue(ok(true));
    show({ more: [esha({ added_new: true })] });
    edit("Esha Nair");
    remove();
    expect(
      await screen.findByRole("heading", {
        name: "Remove Esha Nair from the pool?",
      }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.removeAuctionPlayer).not.toHaveBeenCalled();

    edit("Esha Nair");
    remove();
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(actions.removeAuctionPlayer).toHaveBeenCalledWith(T, "p5"),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Esha Nair is out of the pool"),
    );
  });

  it("is shown as they are now, and only what was changed here is saved", async () => {
    actions.updateAuctionPlayer.mockResolvedValue(ok(true));
    const page = show({ rules, more: [esha()] });
    edit("Esha Nair");
    fireEvent.change(screen.getByLabelText(/Base price of their own/), {
      target: { value: "800" },
    });
    // Another organiser puts them in Juniors meanwhile.
    page.rerender(section({ rules, more: [esha({ category_id: "j" })] }));
    expect(
      screen.getByRole("combobox", { name: "Category" }),
    ).toHaveTextContent("Juniors");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(actions.updateAuctionPlayer).toHaveBeenCalledWith(T, "p5", {
        base_price: 800,
      }),
    );
  });

  it("is saved without a request where nothing was changed", async () => {
    show({ rules, more: [esha()] });
    edit("Esha Nair");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.updateAuctionPlayer).not.toHaveBeenCalled();
  });

  it("closes with a word when somebody else took them out", async () => {
    const page = show({ rules, more: [esha()] });
    edit("Esha Nair");
    page.rerender(section({ rules }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.message).toHaveBeenCalledWith(
      "Esha Nair is no longer in the pool",
    );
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

  it("asks about somebody in the pool whose first name it is", async () => {
    show();
    await search("Asha");
    fireEvent.click(await newPlayerButton("Add “Asha” as a new player"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Asha Rao is in the pool already. Add “Asha” only if that is somebody else.",
    );
    expect(actions.addNewAuctionPlayer).not.toHaveBeenCalled();
    fireEvent.click(await newPlayerButton("Yes, add a second “Asha”"));
    await waitFor(() => expect(actions.addNewAuctionPlayer).toHaveBeenCalled());
  });

  it("is known without the phone number that was pasted with the name", async () => {
    show();
    await search("Asha Rao 98765 43210");
    fireEvent.click(await newPlayerButton("Add “Asha Rao” as a new player"));
    expect(screen.getByRole("alert").textContent).toMatch(
      /^Asha Rao is in the pool already/,
    );
    expect(lookUpPlayers).toHaveBeenCalledWith("Asha Rao", {
      clubId: "club-1",
    });
    expect(actions.addNewAuctionPlayer).not.toHaveBeenCalled();
    fireEvent.click(await newPlayerButton("Yes, add a second “Asha Rao”"));
    await waitFor(() => expect(actions.addNewAuctionPlayer).toHaveBeenCalled());
    expect(actions.addNewAuctionPlayer.mock.calls[0]![1]).toBe("Asha Rao");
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

describe("a pasted list of names", () => {
  const press = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole("button", { name }));
  /** Types the list and waits until its names were looked up. */
  async function paste(text: string, count: string) {
    press("Add players");
    press("Paste a list of names");
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: text },
    });
    press(`Check ${count}`);
    await screen.findByRole("heading", { name: "Who comes in?" });
  }
  const known = (id: string, name: string) => ({ id, name, matches: 12 });
  const finds = (...people: Array<ReturnType<typeof known>>) =>
    lookUpPlayers.mockImplementation(async (name: string) => ({
      players: people.filter((p) => p.name.startsWith(name)),
      more: false,
    }));
  const sent = () =>
    [
      actions.addAuctionPlayers,
      actions.addNewAuctionPlayers,
      actions.addNewAuctionPlayer,
    ].flatMap((action) => action.mock.calls.map(([, what]) => what as unknown));

  it("is shown name by name, and asked about, before anybody goes in", async () => {
    finds(known("u9", "Ravi Kumar"));
    actions.addNewAuctionPlayers.mockResolvedValue(
      ok({ added: ["Imran Qureshi"], held: [] }),
    );
    show();
    await paste(
      "1. Imran Qureshi\n2. Ravi Kumar\n3. Asha Rao\n4. Imran Qureshi",
      "3 names",
    );
    expect(lookUpPlayers).toHaveBeenCalledWith("Ravi Kumar", {
      clubId: "club-1",
    });
    expect(screen.getByText("1 new · 1 to decide")).toBeTruthy();
    expect(
      screen.getByText("Already in the auction: Asha Rao"),
    ).toBeTruthy();
    expect(
      screen.getByText(/Twice in your list, and added once: Imran Qureshi/),
    ).toBeTruthy();

    press("Decide 1 name");
    expect(
      screen.getByRole("heading", { name: "Who is “Ravi Kumar”?" }),
    ).toBeTruthy();
    // Nobody was sent until all of it is decided.
    expect(sent()).toEqual([]);
    press(/^Ravi Kumar.*12 matches/);
    press("Add 2 players");
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("2 players added to the pool"),
    );
    expect(sent()).toEqual([["u9"], ["Imran Qureshi"]]);
    // Back at the search, for the next one.
    expect(screen.getByLabelText("Search players")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Paste a list of names" }),
    ).toBeTruthy();
  });

  it("goes in without whom a tap leaves out", async () => {
    actions.addNewAuctionPlayers.mockResolvedValue(
      ok({ added: ["Sandeep Patil"], held: [] }),
    );
    show();
    await paste("Imran Qureshi\nSandeep Patil", "2 names");
    const imran = screen.getByRole("button", { name: /^Imran Qureshi/ });
    expect(imran).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(imran);
    expect(imran).toHaveAttribute("aria-pressed", "false");
    press("Add 1 player");
    await waitFor(() => expect(sent()).toEqual([["Sandeep Patil"]]));
  });

  it("sends somebody else of a known name alone, as one player however often", async () => {
    finds(known("u9", "Ravi Kumar"));
    actions.addNewAuctionPlayer
      .mockResolvedValueOnce(no("Something went wrong"))
      .mockResolvedValue(ok({ added: 1, skipped: [] }));
    show();
    await paste("Ravi Kumar", "1 name");
    press("Decide 1 name");
    press(/^Somebody else/);
    press("Add 1 player");
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Something went wrong"),
    );
    const again = await screen.findByRole("button", { name: "Add 1 player" });
    await waitFor(() => expect(again).toBeEnabled());
    fireEvent.click(again);
    await waitFor(() =>
      expect(actions.addNewAuctionPlayer).toHaveBeenCalledTimes(2),
    );
    const [first, second] = actions.addNewAuctionPlayer.mock.calls;
    expect(first!.slice(0, 2)).toEqual([T, "Ravi Kumar"]);
    expect(second![2]).toBe(first![2]);
  });

  it("asks about a name whose player came to OpenScorer since it was looked up", async () => {
    actions.addNewAuctionPlayers.mockImplementation(async () => {
      finds(known("u9", "Ravi Kumar"));
      return ok({
        added: ["Imran Qureshi"],
        held: [
          {
            name: "Ravi Kumar",
            reason:
              "Ravi Kumar is already on OpenScorer: add them by search, or this name on its own if it is someone else",
          },
        ],
      });
    });
    show();
    await paste("Imran Qureshi\nRavi Kumar", "2 names");
    press("Add 2 players");
    fireEvent.click(
      await screen.findByRole("button", { name: "Decide 1 name" }),
    );
    expect(screen.getByText("Ravi Kumar is already on OpenScorer.")).toBeTruthy();
    press(/^Ravi Kumar.*12 matches/);
    press("Add 1 player");
    await waitFor(() => expect(sent()).toContainEqual(["u9"]));
  });

  it("goes in parts, says how far it came, and goes on from there", async () => {
    // Letters, as names with a number in them would all sound the same.
    const names = Array.from(
      { length: 30 },
      (_, i) => `Pla${"abcdefghij"[i % 10]}${"kmn"[Math.floor(i / 10)]}o Rao`,
    );
    actions.addNewAuctionPlayers
      .mockResolvedValueOnce(ok({ added: names.slice(0, 25), held: [] }))
      .mockResolvedValueOnce(no("Could not check the names"))
      .mockResolvedValue(ok({ added: names.slice(25), held: [] }));
    show();
    await paste(names.join("\n"), "30 names");
    press("Add 30 players");
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Could not check the names"),
    );
    expect(
      await screen.findByText("25 of 30 are in. Go on with the rest."),
    ).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
    press("Add 5 players");
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("30 players added to the pool"),
    );
    expect(sent()).toEqual([
      names.slice(0, 25),
      names.slice(25),
      names.slice(25),
    ]);
  });

  it("looks up again only the names whose answer was lost", async () => {
    lookUpPlayers.mockImplementation(async (name: string) => {
      if (name === "Sandeep Patil") throw new Error("no line");
      return { players: [], more: false };
    });
    show();
    press("Add players");
    press("Paste a list of names");
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: "Imran Qureshi\nSandeep Patil" },
    });
    press("Check 2 names");
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    lookUpPlayers.mockClear();
    finds();
    fireEvent.click(await screen.findByRole("button", { name: "Check 2 names" }));
    await screen.findByRole("button", { name: "Add 2 players" });
    expect(lookUpPlayers.mock.calls.map(([name]) => name as string)).toEqual([
      "Sandeep Patil",
    ]);
  });

  it("is still there when the dialog was closed by mistake", async () => {
    finds(known("u9", "Ravi Kumar"));
    show();
    await paste("Imran Qureshi\nRavi Kumar", "2 names");
    press("Decide 1 name");
    press(/^Leave them out/);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    press("Add players");
    press("2 pasted names are waiting");
    expect(screen.getByText("1 new · 1 left out")).toBeTruthy();
  });

  it("is still there when the page was left by mistake, until all of it is in", async () => {
    actions.addNewAuctionPlayers.mockResolvedValue(
      ok({ added: ["Imran Qureshi", "Sandeep Patil"], held: [] }),
    );
    const left = show();
    await paste("Imran Qureshi\nSandeep Patil", "2 names");
    left.unmount();

    const again = show();
    press("Add players");
    press("2 pasted names are waiting");
    expect(screen.getByLabelText("One name on each line")).toHaveValue(
      "Imran Qureshi\nSandeep Patil",
    );
    press("Check 2 names");
    fireEvent.click(
      await screen.findByRole("button", { name: "Add 2 players" }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    again.unmount();

    show();
    press("Add players");
    expect(
      screen.getByRole("button", { name: "Paste a list of names" }),
    ).toBeTruthy();
  });

  it("does not take the second tap of a hasty finger for an answer", async () => {
    finds(known("u8", "Bala Iyer Jr"), known("u9", "Ravi Kumar"));
    show();
    await paste("Bala Iyer Jr\nRavi Kumar", "2 names");
    press("Decide 2 names");
    aim.mayGo.mockReturnValueOnce("go").mockReturnValueOnce("soon");
    press(/^Leave them out/);
    press(/^Leave them out/);
    expect(
      screen.getByRole("heading", { name: "Who is “Ravi Kumar”?" }),
    ).toBeTruthy();
  });

  it("holds no more than two hundred names", async () => {
    show();
    press("Add players");
    press("Paste a list of names");
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: {
        value: Array.from({ length: 201 }, (_, i) => `Someone ${i}x`).join(
          "\n",
        ),
      },
    });
    expect(screen.getByText("Paste up to 200 names at a time")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Check 201 names" }),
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
