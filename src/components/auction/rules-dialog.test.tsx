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

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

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

  it("says what is wrong before anything is sent", () => {
    show();
    type(/^Purse per team/, "500");
    fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
    expect(screen.getByRole("alert").textContent).toMatch(
      /purse cannot fill a squad of 3/i,
    );
    expect(saveAuctionRules).not.toHaveBeenCalled();
    // Typing again clears the message.
    type(/^Purse per team/, "5000");
    expect(screen.queryByRole("alert")).toBeNull();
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
