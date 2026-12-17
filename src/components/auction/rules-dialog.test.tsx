import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saveAuctionRules = vi.fn();
vi.mock("~/app/tournaments/auction-actions", () => ({
  saveAuctionRules: (...args: unknown[]) => saveAuctionRules(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { cleanRules, defaultRules } from "~/lib/auction/rules";
import type { AuctionRules } from "~/lib/auction/types";
import { RulesDialog } from "./rules-dialog";

const rules: AuctionRules = {
  ...defaultRules(),
  purse: 10_000,
  base_price: 200,
  increments: [{ from: 0, step: 100 }],
  min_squad: 3,
  max_squad: 5,
};

function show(over: Partial<AuctionRules> = {}) {
  const onOpenChange = vi.fn();
  render(
    <RulesDialog
      tournamentId="t1"
      rules={{ ...rules, ...over }}
      open
      onOpenChange={onOpenChange}
    />,
  );
  return onOpenChange;
}

const type = (label: RegExp | string | HTMLElement, value: string) =>
  fireEvent.change(
    label instanceof HTMLElement ? label : screen.getByLabelText(label),
    { target: { value } },
  );

beforeEach(() => {
  saveAuctionRules.mockReset();
  saveAuctionRules.mockResolvedValue({ data: true, error: null });
});

describe("the rules form", () => {
  it("saves what was set, as rules the server takes", async () => {
    const closed = show();
    type(/^Purse per team/, "25,000");
    type("Largest squad", "8");
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    await waitFor(() => expect(saveAuctionRules).toHaveBeenCalled());
    const [id, sent] = saveAuctionRules.mock.calls[0]!;
    expect(id).toBe("t1");
    expect(cleanRules(sent)).toMatchObject({
      purse: 25_000,
      max_squad: 8,
      base_price: 200,
      unit: "points",
    });
    await waitFor(() => expect(closed).toHaveBeenCalledWith(false));
  });

  it("says a mistake under the field it is in, and goes to it", async () => {
    show();
    type(/^Purse per team/, "500");
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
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

  it("offers bigger steps at higher prices, and shows how bids go", async () => {
    show();
    // One step to begin with: 200, then 100 a bid.
    expect(
      screen.getByText(/From the base price, bids go/).parentElement,
    ).toHaveTextContent("200 → 300 → 400 → …");
    fireEvent.click(
      screen.getByRole("radio", { name: /Bigger steps at higher prices/ }),
    );
    // Three levels, worked out from the step and the base price.
    expect(screen.getByLabelText("Below")).toHaveValue("1000");
    expect(screen.getByLabelText("From 1,000, below")).toHaveValue("3000");
    expect(
      screen.getByText(/From the base price, bids go/).parentElement,
    ).toHaveTextContent(
      "200 → 300 → 400 → … → 900 → 1,000 → 1,200 → 1,400 → … → 2,800 → 3,000 → 3,500 → 4,000 → …",
    );
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    await waitFor(() => expect(saveAuctionRules).toHaveBeenCalled());
    expect(cleanRules(saveAuctionRules.mock.calls[0]![1]).increments).toEqual([
      { from: 0, step: 100 },
      { from: 1_000, step: 200 },
      { from: 3_000, step: 500 },
    ]);
  });

  it("marks a level that starts below the one before it", () => {
    show();
    fireEvent.click(
      screen.getByRole("radio", { name: /Bigger steps at higher prices/ }),
    );
    type("Below", "5000");
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    const next = screen.getByLabelText("From 5,000, below");
    expect(next.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(
        next.getAttribute("aria-describedby")!.split(" ")[0]!,
      )!.textContent,
    ).toBe("Must be more than 5,000, where the level before starts");
    expect(saveAuctionRules).not.toHaveBeenCalled();
  });

  it("says what the purse means for a team's first bid", () => {
    show();
    // 10,000 for 3 to 5 players: 2 others kept at 200.
    expect(
      screen.getByText(/^Each team has 10,000 pts for 3 to 5 players/),
    ).toHaveTextContent(
      "The most it can bid for its first player is 9,600 pts: it keeps 200 pts for each of the 2 others it still needs.",
    );
  });

  it("does not stop on a field that is no longer shown", async () => {
    show();
    fireEvent.click(screen.getByText("More options"));
    type("Base price when they come back (percent)", "5");
    fireEvent.click(
      screen.getByRole("checkbox", { name: /May come up again/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    await waitFor(() => expect(saveAuctionRules).toHaveBeenCalled());
    expect(cleanRules(saveAuctionRules.mock.calls[0]![1])).toMatchObject({
      reoffer_unsold: false,
    });
  });

  it("says what the server refused above the buttons", async () => {
    saveAuctionRules.mockResolvedValue({
      data: null,
      error: "Pause the auction to change its rules",
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Pause the auction to change its rules",
    );
  });

  it("switches every amount's label between points and money", () => {
    show();
    expect(screen.getByLabelText("Purse per team (points)")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Money" }));
    expect(screen.getByLabelText("Purse per team (₹)")).toBeTruthy();
    type("Currency sign", "$");
    expect(screen.getByLabelText("Base price ($)")).toBeTruthy();
  });

  it("adds a category with its own base price and limit", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Add a category" }));
    type("Name", "Marquee");
    type(/^Most per team/, "2");
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    await waitFor(() => expect(saveAuctionRules).toHaveBeenCalled());
    const clean = cleanRules(saveAuctionRules.mock.calls[0]![1]);
    expect(clean.categories).toEqual([
      expect.objectContaining({
        name: "Marquee",
        base_price: 200,
        max_per_team: 2,
      }),
    ]);
  });

  it("offers the clock only where owners bid from their phones", async () => {
    show();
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
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    await waitFor(() => expect(saveAuctionRules).toHaveBeenCalled());
    expect(cleanRules(saveAuctionRules.mock.calls[0]![1])).toMatchObject({
      owner_bidding: true,
      timer_seconds: 20,
      auto_close: true,
    });
  });

  it("shows the server's refusal and stays open", async () => {
    saveAuctionRules.mockResolvedValue({
      data: null,
      error: "Lions has already spent more than this purse",
    });
    const closed = show();
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(
        /Lions has already/,
      ),
    );
    expect(closed).not.toHaveBeenCalled();
  });
});
