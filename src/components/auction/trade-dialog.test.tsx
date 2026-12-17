import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const recordAuctionTrade = vi.fn();
vi.mock("~/app/tournaments/auction-actions", () => ({
  recordAuctionTrade: (...args: unknown[]) => recordAuctionTrade(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { summarise } from "~/lib/auction/summary";
import { auctionData, sale, T } from "./__fixtures__/auction";
import { TradeDialog } from "./trade-dialog";

// The drop-downs measure and capture the pointer, which jsdom lacks.
beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
  window.HTMLElement.prototype.setPointerCapture = vi.fn();
  window.HTMLElement.prototype.releasePointerCapture = vi.fn();
});

function show() {
  const data = auctionData({
    status: "finished",
    sales: [
      sale("p1", "Asha Rao", "ta", 400),
      sale("p4", "Dev Patel", "ta", 200),
      sale("p2", "Bala Iyer", "tb", 300),
    ],
  });
  const onOpenChange = vi.fn();
  render(
    <TradeDialog
      tournamentId={T}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
      rules={data.auction!.rules}
      onOpenChange={onOpenChange}
    />,
  );
  return onOpenChange;
}

/** Picks `option` in the nth drop-down named `label`. */
async function choose(label: string, option: string, nth = 0) {
  const user = userEvent.setup();
  await user.click(screen.getAllByRole("combobox", { name: label })[nth]!);
  await user.click(await screen.findByRole("option", { name: option }));
}

const record = () => screen.getByRole("button", { name: "Record the trade" });

beforeEach(() => {
  recordAuctionTrade.mockReset();
  recordAuctionTrade.mockResolvedValue({ data: true, error: null });
});

describe("recording a trade", () => {
  it("reads the trade back before it is recorded", async () => {
    const user = userEvent.setup();
    const closed = show();
    // Until it can be pressed, the button says what is still missing.
    expect(
      screen.getByRole("button", { name: "Choose both teams" }),
    ).toHaveProperty("disabled", true);
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    expect(
      screen.getByRole("button", { name: "Choose players or a payment" }),
    ).toHaveProperty("disabled", true);
    await user.click(screen.getByRole("checkbox", { name: /Dev Patel/ }));
    await user.click(screen.getByRole("checkbox", { name: /Bala Iyer/ }));
    await user.click(record());

    // Said in words first; nothing has been sent.
    const summary = within(screen.getByRole("status"));
    expect(summary.getByText("Lions gives Dev Patel")).toBeTruthy();
    expect(summary.getByText("Tigers gives Bala Iyer")).toBeTruthy();
    expect(summary.getByText(/cannot be undone/)).toBeTruthy();
    expect(recordAuctionTrade).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Yes, record it" }));
    await waitFor(() =>
      expect(recordAuctionTrade).toHaveBeenCalledWith(T, {
        a: { team_id: "ta", player_ids: ["p4"] },
        b: { team_id: "tb", player_ids: ["p2"] },
        a_pays_b: 0,
        note: null,
      }),
    );
    await waitFor(() => expect(closed).toHaveBeenCalledWith(false));
  });

  it("sends who pays whom the right way round", async () => {
    const user = userEvent.setup();
    show();
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await choose("Payment between them", "Tigers pays Lions");
    await user.type(screen.getByLabelText(/^Amount/), "150");
    await user.click(record());
    expect(
      within(screen.getByRole("status")).getByText("Tigers pays Lions 150 pts"),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Yes, record it" }));
    await waitFor(() => expect(recordAuctionTrade).toHaveBeenCalled());
    // Negative: the second team pays the first.
    expect(recordAuctionTrade.mock.calls[0]![1]).toMatchObject({
      a: { team_id: "ta", player_ids: [] },
      b: { team_id: "tb", player_ids: [] },
      a_pays_b: -150,
    });
  });

  it("reads it back again when anything is changed", async () => {
    const user = userEvent.setup();
    show();
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await user.click(screen.getByRole("checkbox", { name: /Dev Patel/ }));
    await user.click(record());
    expect(screen.getByRole("button", { name: "Yes, record it" })).toBeTruthy();
    // A second player added after the read-back: not recorded unread.
    await user.click(screen.getByRole("checkbox", { name: /Asha Rao/ }));
    expect(screen.queryByRole("button", { name: "Yes, record it" })).toBeNull();
    await user.click(record());
    expect(
      within(screen.getByRole("status")).getByText(
        "Lions gives Asha Rao, Dev Patel",
      ),
    ).toBeTruthy();
  });

  it("does not offer the other side's team twice", async () => {
    const user = userEvent.setup();
    show();
    await choose("Team", "Lions", 0);
    await user.click(screen.getAllByRole("combobox", { name: "Team" })[1]!);
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Tigers"]);
  });

  it("shows a refusal and stays open", async () => {
    recordAuctionTrade.mockResolvedValue({
      data: null,
      error: "This team's squad is full",
    });
    const user = userEvent.setup();
    const closed = show();
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await user.click(screen.getByRole("checkbox", { name: /Dev Patel/ }));
    await user.click(record());
    await user.click(screen.getByRole("button", { name: "Yes, record it" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "This team's squad is full",
    );
    expect(closed).not.toHaveBeenCalled();
  });
});
