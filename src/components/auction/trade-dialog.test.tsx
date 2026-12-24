import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const recordAuctionTrade = vi.fn();
vi.mock("~/app/tournaments/auction-actions", () => ({
  recordAuctionTrade: (...args: unknown[]) => recordAuctionTrade(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import { summarise } from "~/lib/auction/summary";
import type { AuctionData, ResultsDoc, Trade } from "~/lib/auction/types";
import {
  auctionData,
  sale,
  T,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { TradeDialog } from "./trade-dialog";

// The drop-downs measure and capture the pointer, which jsdom lacks.
beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn();
  window.HTMLElement.prototype.setPointerCapture = vi.fn();
  window.HTMLElement.prototype.releasePointerCapture = vi.fn();
});

const SALES = [
  sale("p1", "Asha Rao", "ta", 400),
  sale("p4", "Dev Patel", "ta", 200),
  sale("p2", "Bala Iyer", "tb", 300),
];

function show(options: FixtureOptions = {}) {
  const onOpenChange = vi.fn();
  const dialog = (data: AuctionData) => (
    <TradeDialog
      tournamentId={T}
      auction={data.auction!}
      pool={data.pool}
      results={data.results}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
      onOpenChange={onOpenChange}
    />
  );
  const data = auctionData({ status: "finished", sales: SALES, ...options });
  const { rerender } = render(dialog(data));
  /** The auction moves on while the dialog is open. */
  const becomes = (results: Partial<ResultsDoc>) =>
    rerender(dialog({ ...data, results: { ...data.results!, ...results } }));
  return { closed: onOpenChange, becomes };
}

/** Picks `option` in the nth drop-down named `label`. */
async function choose(label: string, option: string, nth = 0) {
  const user = userEvent.setup();
  await user.click(screen.getAllByRole("combobox", { name: label })[nth]!);
  await user.click(await screen.findByRole("option", { name: option }));
}

const record = () => screen.getByRole("button", { name: "Record the trade" });

beforeEach(() => {
  vi.mocked(toast.success).mockClear();
  recordAuctionTrade.mockReset();
  recordAuctionTrade.mockResolvedValue({ data: true, error: null });
});

describe("recording a trade", () => {
  it("reads the trade back before it is recorded", async () => {
    const user = userEvent.setup();
    const { closed } = show();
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
      expect(recordAuctionTrade).toHaveBeenCalledWith(
        T,
        {
          a: { team_id: "ta", player_ids: ["p4"] },
          b: { team_id: "tb", player_ids: ["p2"] },
          a_pays_b: 0,
          note: null,
        },
        expect.any(String),
      ),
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

  it("sends a second try as the same trade, another trade as another", async () => {
    const user = userEvent.setup();
    show();
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await choose("Payment between them", "Lions pays Tigers");
    await user.type(screen.getByLabelText(/^Amount/), "15");
    await user.click(record());
    // The answer is lost on a weak signal: it may have been recorded.
    recordAuctionTrade.mockRejectedValueOnce(new Error("offline"));
    const yes = () => screen.getByRole("button", { name: "Yes, record it" });
    await user.click(yes());
    await screen.findByRole("alert");
    recordAuctionTrade.mockResolvedValueOnce({ data: null, error: "No" });
    await user.click(yes());
    await screen.findByText("No");
    await user.type(screen.getByLabelText(/^Amount/), "0");
    await user.click(record());
    // What was said of the trade before is not said of this one.
    expect(screen.queryByText("No")).toBeNull();
    await user.click(yes());
    await waitFor(() => expect(recordAuctionTrade).toHaveBeenCalledTimes(3));
    const [first, again, other] = recordAuctionTrade.mock.calls.map(
      (call) => call[2] as string,
    );
    expect(first).toMatch(/^[\w-]{8,64}$/);
    expect(again).toBe(first);
    expect(other).not.toBe(first);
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
    const { closed } = show();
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

  it("shows what each team has after it, before it is recorded", async () => {
    const user = userEvent.setup();
    show();
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await user.click(screen.getByRole("checkbox", { name: /Dev Patel/ }));
    await user.click(screen.getByRole("checkbox", { name: /Asha Rao/ }));
    await user.click(screen.getByRole("checkbox", { name: /Bala Iyer/ }));
    expect(screen.queryByRole("list", { name: "Teams" })).toBeNull();
    await user.click(record());

    const [lions, tigers] = [
      ...screen.getByRole("list", { name: "Teams" }).children,
    ] as HTMLElement[];
    expect(lions).toHaveTextContent("Lions");
    expect(lions).toHaveTextContent("9,700 pts left · 1 of 4 players");
    expect(tigers).toHaveTextContent("9,400 pts left · 2 of 4 players");
    // Whom each has then is a tap away.
    const squad = (name: string) =>
      screen.getByRole("list", { name: `${name}'s squad` });
    expect(squad("Lions")).toHaveTextContent("Bala Iyer");
    expect(squad("Lions")).not.toHaveTextContent("Dev Patel");
    expect(squad("Tigers")).toHaveTextContent("Dev Patel");
    // The bidding is over, and one of them is too few now.
    expect(screen.getByRole("status")).toHaveTextContent(
      "Lions has fewer than 2 players.",
    );
    expect(recordAuctionTrade).not.toHaveBeenCalled();
  });

  it("says which team cannot hold it, by how much, and sends nothing", async () => {
    const user = userEvent.setup();
    show({ rules: { max_squad: 2 } });
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await user.click(screen.getByRole("checkbox", { name: /Bala Iyer/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Lions would have 3 players. The most is 2",
    );
    expect(record()).toBeDisabled();
    // One goes the other way: it can be recorded.
    await user.click(screen.getByRole("checkbox", { name: /Dev Patel/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(record()).toBeEnabled();

    await choose("Payment between them", "Tigers pays Lions");
    // Nothing is wrong before anything is typed.
    expect(screen.queryByText("Enter a whole amount")).toBeNull();
    const amount = screen.getByLabelText(/^Amount/);
    await user.type(amount, "some");
    expect(screen.getByText("Enter a whole amount")).toBeInTheDocument();
    await user.clear(amount);
    await user.type(amount, "9900");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Tigers would be 100 pts short",
    );
  });

  it("knows a trade that was recorded though its answer was lost", async () => {
    const user = userEvent.setup();
    const { closed, becomes } = show();
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await user.click(screen.getByRole("checkbox", { name: /Dev Patel/ }));
    await user.click(record());
    recordAuctionTrade.mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "Yes, record it" }));
    await screen.findByRole("alert");
    expect(closed).not.toHaveBeenCalled();

    const [, { a, b, a_pays_b, note }, id] = recordAuctionTrade.mock
      .calls[0] as [string, Pick<Trade, "a" | "b" | "a_pays_b" | "note">, string];
    becomes({
      sales: SALES.map((s) =>
        s.player_id === "p4" ? { ...s, team_id: "tb" } : s,
      ),
      trades: [{ id, a, b, a_pays_b, note, by: "org", at: "" }],
    });
    expect(closed).toHaveBeenCalledWith(false);
    expect(toast.success).toHaveBeenCalledWith("Trade recorded");
    expect(recordAuctionTrade).toHaveBeenCalledTimes(1);
  });

  it("is read back again when another organiser has moved one of them", async () => {
    const user = userEvent.setup();
    const { becomes } = show();
    await choose("Team", "Lions", 0);
    await choose("Team", "Tigers", 1);
    await user.click(screen.getByRole("checkbox", { name: /Dev Patel/ }));
    await user.click(screen.getByRole("checkbox", { name: /Asha Rao/ }));
    await user.click(record());
    becomes({ sales: SALES.filter((s) => s.player_id !== "p4") });
    expect(screen.queryByRole("button", { name: "Yes, record it" })).toBeNull();
    await user.click(record());
    expect(screen.getByRole("status")).toHaveTextContent(
      "Lions gives Asha Rao",
    );
    await user.click(screen.getByRole("button", { name: "Yes, record it" }));
    expect(recordAuctionTrade.mock.calls[0]![1]).toMatchObject({
      a: { team_id: "ta", player_ids: ["p1"] },
    });
  });
});
