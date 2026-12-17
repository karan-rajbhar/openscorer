import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  addAuctionPlayers: vi.fn(),
  addNewAuctionPlayer: vi.fn(),
  getAuctionPoolCandidates: vi.fn(),
  placeAuctionPlayer: vi.fn(),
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

  it("adds a player found on CricScore, looking among the club first", async () => {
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

describe("someone not on CricScore yet", () => {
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

  it("is never offered for an @username", async () => {
    show();
    await search("@rahul");
    await waitFor(() => expect(lookUpPlayers).toHaveBeenCalled());
    expect(
      screen.queryByRole("button", { name: /as a new player/ }),
    ).toBeNull();
  });
});
