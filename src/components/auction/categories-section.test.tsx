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
import { summarise } from "~/lib/auction/summary";
import {
  auctionData,
  lot,
  player,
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

/** `ids`: who is in Marquee. */
function section(options: FixtureOptions = {}, ids = ["p1"]) {
  const data = auctionData({ status: "setup", ...options });
  data.pool!.players = data.pool!.players.map((p) =>
    ids.includes(p.id) ? { ...p, category_id: "m" } : p,
  );
  return (
    <CategoriesSection
      tournamentId={T}
      auction={data.auction!}
      pool={data.pool}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
    />
  );
}
const show = (options: FixtureOptions = {}, ids?: string[]) =>
  render(section(options, ids));
/** The picker of Marquee's players, as it opens. */
const pick = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Add players to Marquee" }),
  );
const row = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}`) });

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
    // It alone: another organiser's change to the rest stays.
    expect(sent).toEqual({
      category: { id: "", name: "Marquee", base_price: 200, max_per_team: 2 },
    });
  });

  it("says a mistake under its field", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    fireEvent.click(screen.getByRole("button", { name: "Save category" }));
    const name = screen.getByLabelText("Category name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(actions.saveAuctionRules).not.toHaveBeenCalled();
  });

  it("says at the price that nobody could bid", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "Marquee" },
    });
    const price = screen.getByLabelText(/^Base price/);
    fireEvent.change(price, { target: { value: "12000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save category" }));
    expect(price.getAttribute("aria-invalid")).toBe("true");
    expect(
      screen.getByText("Nobody could bid: a team has 10,000 pts to spend"),
    ).toBeTruthy();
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

  it("puts players in together, ticked and found by name", async () => {
    actions.setAuctionPlayersCategory.mockResolvedValue(
      ok({ updated: 2, skipped: [] }),
    );
    show({ rules: { categories: [MARQUEE] } });
    pick();
    expect(
      screen.getByRole("button", { name: "Tick who goes in Marquee" }),
    ).toBeDisabled();
    fireEvent.click(row("Bala Iyer"));
    expect(row("Bala Iyer").getAttribute("aria-pressed")).toBe("true");
    // Looking for the next one hides the first, who stays ticked.
    fireEvent.change(screen.getByLabelText("Find a player to put in Marquee"), {
      target: { value: "chetan" },
    });
    expect(screen.queryByText("Bala Iyer")).toBeNull();
    fireEvent.click(row("Chetan Shah"));
    fireEvent.click(
      screen.getByRole("button", { name: "Put 2 players in Marquee" }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("2 players put in Marquee"),
    );
    // The whole list at once.
    expect(actions.setAuctionPlayersCategory.mock.calls).toEqual([
      [T, ["p2", "p3"], "m"],
    ]);
    expect(
      screen.queryByLabelText("Find a player to put in Marquee"),
    ).toBeNull();
  });

  it("ticks a whole group, and none of it again", () => {
    show({
      rules: { categories: [MARQUEE, { ...MARQUEE, id: "j", name: "Juniors" }] },
      more: [player("p5", "Esha Nair", { category_id: "j" })],
    });
    fireEvent.click(screen.getByText("Marquee"));
    pick();
    const group = screen.getByRole("group", { name: "In no category" });
    expect(
      within(screen.getByRole("group", { name: "In another category" })).getByText(
        "In Juniors now",
      ),
    ).toBeTruthy();
    fireEvent.click(within(group).getByRole("button", { name: "Tick all" }));
    expect(
      screen.getByRole("button", { name: "Put 3 players in Marquee" }),
    ).toBeTruthy();
    fireEvent.click(within(group).getByRole("button", { name: "Tick none" }));
    expect(
      screen.getByRole("button", { name: "Tick who goes in Marquee" }),
    ).toBeDisabled();
  });

  it("says why somebody cannot be put in it", () => {
    show({
      status: "live",
      rules: { categories: [MARQUEE] },
      sales: [sale("p2", "Bala Iyer", "ta", 1_000)],
      lot: lot({ player_id: "p3", name: "Chetan Shah" }),
    });
    pick();
    const stay = screen.getByRole("group", {
      name: "These stay where they are",
    });
    for (const why of ["In it already", "In Lions", "On the block"]) {
      expect(within(stay).getByText(why)).toBeTruthy();
    }
    expect(within(stay).queryByRole("button")).toBeNull();
    expect(row("Dev Patel")).toBeTruthy();
  });

  it("says that nobody else can be put in it, or that nobody is there at all", () => {
    const page = show({ rules: { categories: [MARQUEE] } }, [
      "p1",
      "p2",
      "p3",
      "p4",
    ]);
    pick();
    expect(
      screen.getByRole("button", { name: "Nobody else can be put in it" }),
    ).toBeDisabled();
    page.unmount();

    const data = auctionData({
      status: "setup",
      rules: { categories: [MARQUEE] },
    });
    render(
      <CategoriesSection
        tournamentId={T}
        auction={data.auction!}
        pool={{ ...data.pool!, players: [] }}
        summary={summarise(data.auction!, null, data.results, data.live)}
      />,
    );
    pick();
    expect(
      screen.getByText("Nobody is in the pool yet. Add players there first."),
    ).toBeTruthy();
    expect(screen.queryByText(/Everyone who can be/)).toBeNull();
  });

  it("says who was bought while they were being ticked", async () => {
    actions.setAuctionPlayersCategory.mockResolvedValue(
      ok({
        updated: 1,
        skipped: [{ id: "p3", name: "Chetan Shah", reason: "Already in a team" }],
      }),
    );
    show({ rules: { categories: [MARQUEE] } });
    pick();
    fireEvent.click(row("Bala Iyer"));
    fireEvent.click(row("Chetan Shah"));
    fireEvent.click(
      screen.getByRole("button", { name: "Put 2 players in Marquee" }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("1 player put in Marquee"),
    );
    expect(toast.error).toHaveBeenCalledWith(
      "Not moved: Chetan Shah (already in a team)",
    );
  });

  it("saves only what was changed, over what another organiser saved meanwhile", async () => {
    const page = show({ rules: { categories: [MARQUEE] } });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "Icons" },
    });
    page.rerender(
      section({ rules: { categories: [{ ...MARQUEE, base_price: 1_500 }] } }),
    );
    // Nobody has touched the price here: it is shown as it is now.
    expect(screen.getByLabelText<HTMLInputElement>(/^Base price/).value).toBe(
      "1500",
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(actions.saveAuctionRules).toHaveBeenCalled());
    expect(actions.saveAuctionRules.mock.calls[0]![1]).toEqual({
      category: { id: "m", name: "Icons" },
    });
  });

  it("lifts a limit that was emptied, and sends nothing where nothing was changed", async () => {
    show({ rules: { categories: [MARQUEE] } });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.queryByLabelText("Category name")).toBeNull();
    expect(actions.saveAuctionRules).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText(/^Most per team/), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(actions.saveAuctionRules).toHaveBeenCalled());
    expect(actions.saveAuctionRules.mock.calls[0]![1]).toEqual({
      category: { id: "m", max_per_team: null },
    });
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
    expect(actions.saveAuctionRules.mock.calls[0]![1]).toEqual({
      without_category: "m",
    });
  });
});
