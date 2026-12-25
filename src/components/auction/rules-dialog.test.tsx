import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saveAuctionRules = vi.fn();
vi.mock("~/app/tournaments/auction-actions", () => ({
  saveAuctionRules: (...args: unknown[]) => saveAuctionRules(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { changedRules, cleanRules, defaultRules } from "~/lib/auction/rules";
import type { AuctionRules } from "~/lib/auction/types";
import { RuleList, RulesDialog, type RulePart } from "./rules-dialog";

const rules: AuctionRules = {
  ...defaultRules(),
  purse: 10_000,
  base_price: 200,
  increments: [{ from: 0, step: 100 }],
  min_squad: 3,
  max_squad: 5,
};

let stored = rules;

/** One rule's form, as the Auction tab opens it. */
function show(part: RulePart, over: Partial<AuctionRules> = {}) {
  const onOpenChange = vi.fn();
  stored = { ...rules, ...over };
  render(
    <RulesDialog
      tournamentId="t1"
      rules={{ ...rules, ...over }}
      part={part}
      open
      onOpenChange={onOpenChange}
    />,
  );
  return onOpenChange;
}

const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
/** The rules as the server would have them after the change sent. */
const saved = async () => {
  await waitFor(() => expect(saveAuctionRules).toHaveBeenCalled());
  return changedRules(stored, saveAuctionRules.mock.calls[0]![1]);
};

const type = (label: RegExp | string | HTMLElement, value: string) =>
  fireEvent.change(
    label instanceof HTMLElement ? label : screen.getByLabelText(label),
    { target: { value } },
  );

const category = (id: string, name: string) => ({
  id,
  name,
  base_price: 200,
  max_per_team: null,
});

beforeEach(() => {
  saveAuctionRules.mockReset();
  saveAuctionRules.mockResolvedValue({ data: true, error: null });
});

describe("the list of rules", () => {
  it("says each rule in plain words, and opens the one tapped", () => {
    const onPick = vi.fn();
    render(
      <RuleList
        rules={{
          ...rules,
          order: "category",
          categories: [category("a", "Batters"), category("b", "Bowlers")],
        }}
        onPick={onPick}
      />,
    );
    const lines = screen
      .getAllByRole("listitem")
      .map((li) => within(li).getByRole("button").textContent);
    expect(lines).toEqual([
      "Purse and base price10,000 pts a team, bidding from 200 pts",
      "Squad size3 to 5 players a team",
      "Bid stepsEach bid adds 100 pts",
      "Who comes up nextBatters, then Bowlers",
      "Unsold playersUnsold players can come back at 50 percent of their base price",
      "Who bidsThe auctioneer takes every bid",
    ]);
    fireEvent.click(screen.getByRole("button", { name: /^Bid steps/ }));
    expect(onPick).toHaveBeenCalledWith("steps");
  });

  it("speaks of one player where a squad is one", () => {
    render(
      <RuleList
        rules={{ ...rules, min_squad: 1, max_squad: 1 }}
        onPick={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /^Squad size/ })).toHaveTextContent(
      "1 player a team",
    );
  });
});

describe("one rule's form", () => {
  it("saves what was set and leaves the other rules as they stand", async () => {
    const closed = show("money", { max_squad: 4 });
    // Only its own fields.
    expect(screen.queryByLabelText("Largest squad")).toBeNull();
    type(/^Purse per team/, "25,000");
    save();
    expect(await saved()).toEqual(
      cleanRules({ ...rules, max_squad: 4, purse: 25_000 }),
    );
    expect(saveAuctionRules.mock.calls[0]![0]).toBe("t1");
    await waitFor(() => expect(closed).toHaveBeenCalledWith(false));
  });

  it("says a mistake under the field it is in, and goes to it", async () => {
    show("money");
    type(/^Purse per team/, "500");
    save();
    const purse = screen.getByLabelText(/^Purse per team/);
    expect(purse.getAttribute("aria-invalid")).toBe("true");
    const [said] = purse.getAttribute("aria-describedby")!.split(" ");
    expect(document.getElementById(said!)!.textContent).toMatch(
      /cannot fill their squads: 3 players at 200 pts each is 600 pts/i,
    );
    await waitFor(() => expect(document.activeElement).toBe(purse));
    expect(saveAuctionRules).not.toHaveBeenCalled();
    // Correcting the field clears its message.
    type(/^Purse per team/, "5000");
    expect(purse.getAttribute("aria-invalid")).toBeNull();
  });

  it("takes no purse below what a category starts at", () => {
    show("money", { categories: [{ ...category("a", "Icons"), base_price: 9_000 }] });
    type(/^Purse per team/, "8000");
    save();
    expect(
      screen.getByLabelText(/^Purse per team/).getAttribute("aria-invalid"),
    ).toBe("true");
    expect(
      screen.getByText(
        "Nobody could bid for players in Icons: they start at 9,000 pts",
      ),
    ).toBeTruthy();
    expect(saveAuctionRules).not.toHaveBeenCalled();
  });

  it("says a mistake whose field is in another rule above the buttons", () => {
    show("squads", { purse: 1_000 });
    type("Smallest squad", "6");
    type("Largest squad", "8");
    save();
    expect(screen.getByRole("alert").textContent).toMatch(
      /cannot fill their squads: 6 players at 200 pts each/i,
    );
    expect(saveAuctionRules).not.toHaveBeenCalled();
  });

  it("offers bigger steps at higher prices, and shows how bids go", async () => {
    show("steps");
    // One step to begin with: 200, then 100 a bid.
    expect(
      screen.getByText(/From the base price, bids go/).parentElement,
    ).toHaveTextContent("200 → 300 → 400 → …");
    fireEvent.click(
      screen.getByRole("radio", { name: /Bigger steps at higher prices/ }),
    );
    // Three levels, worked out from the step and the base price.
    const level = (name: string) =>
      within(screen.getByRole("group", { name })).getByLabelText("Up to");
    expect(level("Bids up to 1,000")).toHaveValue("1000");
    expect(level("Bids from 1,000 to 3,000")).toHaveValue("3000");
    expect(
      screen.getByText(/From the base price, bids go/).parentElement,
    ).toHaveTextContent(
      "200 → 300 → 400 → … → 900 → 1,000 → 1,200 → 1,400 → … → 2,800 → 3,000 → 3,500 → 4,000 → …",
    );
    save();
    expect((await saved()).increments).toEqual([
      { from: 0, step: 100 },
      { from: 1_000, step: 200 },
      { from: 3_000, step: 500 },
    ]);
  });

  it("marks a level that starts below the one before it", () => {
    show("steps");
    fireEvent.click(
      screen.getByRole("radio", { name: /Bigger steps at higher prices/ }),
    );
    type(screen.getAllByLabelText("Up to")[0]!, "5000");
    save();
    const next = screen.getAllByLabelText("Up to")[1]!;
    expect(next.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(
        next.getAttribute("aria-describedby")!.split(" ")[0]!,
      )!.textContent,
    ).toBe("Must be more than 5,000, where the level before starts");
    expect(saveAuctionRules).not.toHaveBeenCalled();
  });

  it("says what the purse means for a team's first bid", () => {
    show("money");
    // 10,000 for 3 to 5 players: 2 others kept at 200.
    expect(
      screen.getByText(/^Each team has 10,000 pts for 3 to 5 players/),
    ).toHaveTextContent(
      "The most it can bid for its first player is 9,600 pts: it keeps 200 pts for each of the 2 others it still needs.",
    );
  });

  it("does not stop on a field that is no longer shown", async () => {
    show("unsold");
    type("Base price when they come back (percent)", "5");
    fireEvent.click(
      screen.getByRole("checkbox", { name: /May come up again/ }),
    );
    save();
    expect(await saved()).toMatchObject({ reoffer_unsold: false });
  });

  it("switches every amount's label between points and money", () => {
    show("money");
    expect(screen.getByLabelText("Purse per team (points)")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Money" }));
    expect(screen.getByLabelText("Purse per team (₹)")).toBeTruthy();
    type("Currency sign", "$");
    expect(screen.getByLabelText("Base price ($)")).toBeTruthy();
  });

  it("puts the categories in the order they come up", async () => {
    show("order", {
      order: "random",
      categories: [
        category("a", "Batters"),
        category("b", "Bowlers"),
        category("c", "Keepers"),
      ],
    });
    // Only where it matters.
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Category by category/ }));
    const move = (name: string, to: "up" | "down") =>
      screen.getByRole("button", { name: `Move ${name} ${to}` });
    fireEvent.click(move("Keepers", "up"));
    expect(document.activeElement).toBe(move("Keepers", "up"));
    expect(screen.getByText("Keepers is number 2 of 3")).toBeTruthy();
    fireEvent.click(move("Keepers", "up"));
    // First now: it can only go down, and that arrow has the focus.
    expect(move("Keepers", "up")).toBeDisabled();
    expect(document.activeElement).toBe(move("Keepers", "down"));
    // Down as well as up: one tap for the last place but one.
    fireEvent.click(move("Batters", "down"));
    expect(screen.getByText("Batters is number 3 of 3")).toBeTruthy();
    expect(move("Batters", "down")).toBeDisabled();
    expect(document.activeElement).toBe(move("Batters", "up"));
    fireEvent.click(move("Batters", "up"));
    save();
    const sent = await saved();
    // The order alone, not the categories as this form knew them.
    expect(saveAuctionRules.mock.calls[0]![1]).toEqual({
      order: "category",
      category_order: ["c", "a", "b"],
    });
    expect(sent.order).toBe("category");
    expect(sent.categories.map((c) => c.id)).toEqual(["c", "a", "b"]);
  });

  it("offers category by category only once there are categories", () => {
    show("order");
    expect(screen.queryByRole("radio", { name: /Category/ })).toBeNull();
    expect(screen.getByText(/add categories on the Auction tab/)).toBeTruthy();
  });

  it("offers the clock only where owners bid from their phones", async () => {
    show("bids");
    expect(screen.queryByLabelText(/^Clock for each bid/)).toBeNull();
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /Team owners may bid from their own phones/,
      }),
    );
    type(/^Clock for each bid/, "20");
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /Sell by itself when the clock runs out/,
      }),
    );
    save();
    expect(await saved()).toMatchObject({
      owner_bidding: true,
      timer_seconds: 20,
      auto_close: true,
    });
  });

  it("has the owners' clock again after their bids were turned off by mistake", async () => {
    const owners = () =>
      screen.getByRole("checkbox", {
        name: /Team owners may bid from their own phones/,
      });
    const open = (now: AuctionRules) =>
      render(
        <RulesDialog
          tournamentId="turned off"
          rules={now}
          part="bids"
          open
          onOpenChange={vi.fn()}
        />,
      );
    stored = {
      ...rules,
      owner_bidding: true,
      timer_seconds: 20,
      auto_close: true,
    };
    const page = open(stored);
    fireEvent.click(owners());
    save();
    const off = await saved();
    // The server does not keep it.
    expect(off).toMatchObject({ owner_bidding: false, timer_seconds: null });
    page.unmount();

    open(off);
    fireEvent.click(owners());
    expect(
      screen.getByLabelText<HTMLInputElement>(/^Clock for each bid/).value,
    ).toBe("20");
    expect(
      screen.getByRole("checkbox", {
        name: /Sell by itself when the clock runs out/,
      }),
    ).toBeChecked();
  });

  it("shows the server's refusal and stays open", async () => {
    saveAuctionRules.mockResolvedValue({
      data: null,
      error: "Lions has already spent more than this purse",
    });
    const closed = show("money");
    save();
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(
        /Lions has already/,
      ),
    );
    expect(closed).not.toHaveBeenCalled();
  });
});
