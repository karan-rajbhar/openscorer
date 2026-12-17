import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  saveAuctionRules: vi.fn(),
  setAuctionPlayersCategory: vi.fn(),
}));
vi.mock("~/app/tournaments/auction-actions", () => actions);
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

import { toast } from "sonner";
import { cleanRules } from "~/lib/auction/rules";
import { summarise } from "~/lib/auction/summary";
import {
  auctionData,
  lot,
  sale,
  T,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { CategoriesSection } from "./categories-section";

const MARQUEE = {
  id: "m",
  name: "Marquee",
  base_price: 1_000,
  max_per_team: 1,
};

function show(options: FixtureOptions = {}) {
  const data = auctionData({ status: "setup", ...options });
  if (options.more === undefined) {
    // Asha is in Marquee.
    data.pool!.players[0] = { ...data.pool!.players[0]!, category_id: "m" };
  }
  render(
    <CategoriesSection
      tournamentId={T}
      auction={data.auction!}
      pool={data.pool}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
    />,
  );
}

const ok = <V,>(data: V) => ({ data, error: null });

beforeEach(() => {
  vi.clearAllMocks();
  actions.saveAuctionRules.mockResolvedValue(ok(true));
  actions.setAuctionPlayersCategory.mockResolvedValue(
    ok({ updated: 1, skipped: [] }),
  );
});

describe("categories on the Auction tab", () => {
  it("adds one with its own base price and limit, on the page", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "Marquee" },
    });
    fireEvent.change(screen.getByLabelText(/^Most per team/), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save category" }));
    await waitFor(() => expect(actions.saveAuctionRules).toHaveBeenCalled());
    const [id, sent] = actions.saveAuctionRules.mock.calls[0]!;
    expect(id).toBe(T);
    expect(cleanRules(sent).categories).toEqual([
      expect.objectContaining({
        name: "Marquee",
        base_price: 200,
        max_per_team: 2,
      }),
    ]);
  });

  it("says a mistake under its field", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    fireEvent.click(screen.getByRole("button", { name: "Save category" }));
    const name = screen.getByLabelText("Category name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(actions.saveAuctionRules).not.toHaveBeenCalled();
  });

  it("lists each category's players, and takes one out", async () => {
    show({ rules: { categories: [MARQUEE] } });
    const players = screen.getByRole("list", { name: "Players in Marquee" });
    expect(within(players).getByText("Asha Rao")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Take Asha Rao out of Marquee" }),
    );
    await waitFor(() =>
      expect(actions.setAuctionPlayersCategory).toHaveBeenCalledWith(
        T,
        ["p1"],
        null,
      ),
    );
  });

  it("puts a player in with one tap, found by name", async () => {
    show({ rules: { categories: [MARQUEE] } });
    fireEvent.click(
      screen.getByRole("button", { name: "Add players to Marquee" }),
    );
    fireEvent.change(screen.getByLabelText("Find a player to put in Marquee"), {
      target: { value: "bala" },
    });
    const found = screen.getByRole("list", {
      name: "Players to put in Marquee",
    });
    expect(within(found).queryByText("Chetan Shah")).toBeNull();
    fireEvent.click(
      within(found).getByRole("button", { name: "Put Bala Iyer in Marquee" }),
    );
    await waitFor(() =>
      expect(actions.setAuctionPlayersCategory).toHaveBeenCalledWith(
        T,
        ["p2"],
        "m",
      ),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Bala Iyer is in Marquee"),
    );
  });

  it("keeps a bought player where they were bought", () => {
    show({
      status: "live",
      rules: { categories: [MARQUEE] },
      sales: [sale("p1", "Asha Rao", "ta", 1_000)],
    });
    expect(screen.getByText("In Lions")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Take Asha Rao out of Marquee" }),
    ).toBeNull();
    // Between players a category changes while the auction runs.
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("waits for the player on the block before a category changes", () => {
    show({
      status: "live",
      rules: { categories: [MARQUEE] },
      lot: lot({ player_id: "p2", name: "Bala Iyer" }),
    });
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(
      screen.getByText(/Sell or pass the player on the block to add, change/),
    ).toBeTruthy();
  });

  it("removes one after asking, its players going to none", async () => {
    show({ rules: { categories: [MARQUEE] } });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/player goes to no category/)).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Remove",
      }),
    );
    await waitFor(() => expect(actions.saveAuctionRules).toHaveBeenCalled());
    expect(
      cleanRules(actions.saveAuctionRules.mock.calls[0]![1]).categories,
    ).toEqual([]);
  });
});
