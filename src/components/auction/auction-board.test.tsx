import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({ watchDoc: () => () => undefined }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const sendAuctionCommand = vi.fn();
vi.mock("./send-command", () => ({
  sendAuctionCommand: (...args: unknown[]) => sendAuctionCommand(...args),
}));
const viewer = { user: null as { id: string } | null, loading: false };
vi.mock("~/lib/auth", () => ({ useAuth: () => viewer }));
vi.mock("~/lib/sign-in", () => ({
  useSignInHref: () => "/auth/login?redirect=%2Ftournaments%2Fx%2Fauction",
}));

import {
  auctionData,
  lot,
  sale,
  T,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { AuctionBoard } from "./auction-board";

function show(options: FixtureOptions = {}, serverNow = Date.now()) {
  return render(
    <AuctionBoard
      tournamentId={T}
      initial={auctionData(options)}
      serverNow={serverNow}
    />,
  );
}

beforeEach(() => {
  viewer.user = null;
  viewer.loading = false;
  sendAuctionCommand.mockReset();
  sendAuctionCommand.mockResolvedValue({ ok: true, status: "applied" });
});

describe("for everyone", () => {
  it("shows the player on the block, the bid and every purse", () => {
    show({
      lot: lot({ amount: 300, bids: 2, team_id: "tb" }),
      sales: [sale("p4", "Dev Patel", "ta", 1_200)],
    });
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.getByText("300 pts")).toBeTruthy();
    expect(screen.getByText("Held by")).toBeTruthy();
    // What Tigers would have if the hammer fell at 300.
    expect(screen.getByText(/left if sold now/).textContent).toBe(
      "9,700 pts left if sold now",
    );
    const teams = screen.getByRole("list", { name: "Teams and purses" });
    expect(teams.textContent).toMatch(/Lions.*1 of 4 players.*8,800 pts/);
    expect(teams.textContent).toMatch(/Tigers.*Holds the bid.*10,000 pts/);
    // Nothing to tap for someone only watching.
    expect(screen.queryByRole("button", { name: /^Bid/ })).toBeNull();
  });

  it("shows who the player is, their photo and their figures", () => {
    show({ lot: lot() });
    const card = screen.getByRole("region", { name: "On the block" });
    expect(within(card).getByText("All-rounder")).toBeTruthy();
    const figures = within(card).getByRole("group", {
      name: "Career figures",
    });
    expect(figures.textContent).toBe("Matches12Runs340Wickets9Strike rate131");
    // The rest in a fold, each figure once.
    const fold = screen
      .getByText("Career figures", { selector: "h3" })
      .closest("details")!;
    expect(fold.textContent).toMatch(/Bowling.*Economy7/);
    expect(fold.textContent).not.toMatch(/Runs340/);
    expect(
      within(fold).getByRole("link", { name: /Full profile/ }),
    ).toHaveAttribute("target", "_blank");
  });

  it("says so for a player with no matches yet", () => {
    show({ lot: lot({ player_id: "p2", name: "Bala Iyer" }) });
    const card = screen.getByRole("region", { name: "On the block" });
    expect(within(card).getByText("No matches on CricScore yet")).toBeTruthy();
    expect(screen.queryByText("Career figures", { selector: "h3" })).toBeNull();
  });

  it("says so before the auction starts", () => {
    show({ status: "setup" });
    expect(
      screen.getByText(
        /The auction has not started\. 2 teams will have 10,000 pts each/,
      ),
    ).toBeTruthy();
  });

  it("names the last outcome between players", () => {
    show({
      unsold: ["p2"],
      last: {
        seq: 1,
        player_id: "p2",
        name: "Bala Iyer",
        outcome: "unsold",
        team_id: null,
        price: null,
        at: "2026-12-16T10:00:00.000Z",
      },
    });
    expect(screen.getByText("Bala Iyer went unsold")).toBeTruthy();
  });

  it("points owners to sign in where owners bid", () => {
    show({ rules: { owner_bidding: true }, lot: lot() });
    expect(
      screen.getByRole("link", { name: "sign in" }).getAttribute("href"),
    ).toMatch(/^\/auth\/login/);
  });
});

describe("for a team's owner", () => {
  const owners = { rules: { owner_bidding: true } };

  /** The row of the owner's table: its label, now, and if they win. */
  const row = (name: string) =>
    within(screen.getByRole("region", { name: "Your bid" }))
      .getByRole("row", { name: new RegExp(`^${name}`) })
      .querySelectorAll("td");
  const cells = (name: string) => [...row(name)].map((td) => td.textContent);

  it("sees where the team stands and what a win would leave", () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    // The next bid is 400: 2 players are needed, 1 kept back at 200.
    expect(screen.getByText(/If you win this player at/)).toHaveTextContent(
      "400 pts",
    );
    expect(cells("Left to spend")).toEqual(["10,000 pts", "9,600 pts"]);
    expect(cells("Squad")).toEqual(["0 of 4", "1 of 4"]);
    expect(cells("Still needed")).toEqual(["2", "1"]);
    expect(cells("Most you can bid")).toEqual(["9,800 pts", "9,600 pts"]);
    expect(
      screen.getByText(
        "1 other team could still bid more. The most any of them may bid is 9,800 pts (Tigers).",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Nobody in your squad yet.")).toBeTruthy();
  });

  it("while holding the bid, sees what winning at it would leave", () => {
    viewer.user = { id: "owner-a" };
    show({
      ...owners,
      lot: lot({ amount: 300, bids: 2, team_id: "ta" }),
      sales: [sale("p4", "Dev Patel", "ta", 1_200)],
    });
    expect(cells("Left to spend")).toEqual(["8,800 pts", "8,500 pts"]);
    expect(cells("Still needed")).toEqual(["1", "None"]);
    expect(screen.getByText(/Your squad so far: 1 other\./)).toBeTruthy();
  });

  it("is told when nobody else could go past the price", () => {
    viewer.user = { id: "owner-a" };
    show({
      ...owners,
      lot: lot({ amount: 300, bids: 2, team_id: "tb" }),
      // Tigers have a full squad.
      sales: ["p1", "p2", "p3", "p4"].map((p) => sale(p, p, "tb", 100)),
    });
    expect(
      screen.getByText(
        "No other team could bid more: at this price they are yours.",
      ),
    ).toBeTruthy();
  });

  it("sees what another amount would leave as it is typed", () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    fireEvent.click(screen.getByRole("button", { name: "Another amount" }));
    fireEvent.change(screen.getByLabelText(/^Bid \(/), {
      target: { value: "1,000" },
    });
    expect(
      screen.getByText(
        "If Lions wins at this price: 9,000 pts left, and up to 9,000 pts for the next player.",
      ),
    ).toBeTruthy();
  });

  it("bids for their own team at the next step", async () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    fireEvent.click(screen.getByRole("button", { name: "Bid 400 pts" }));
    await waitFor(() => expect(sendAuctionCommand).toHaveBeenCalled());
    expect(sendAuctionCommand).toHaveBeenCalledWith(
      T,
      { type: "bid", team_id: "ta", amount: 400 },
      7,
    );
  });

  it("cannot raise their own bid", () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "ta" }) });
    expect(
      screen.getByRole("button", { name: "You hold the bid" }),
    ).toHaveProperty("disabled", true);
  });

  it("cannot bid once the clock has run out", () => {
    viewer.user = { id: "owner-a" };
    const now = Date.parse("2026-12-16T10:01:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      show(
        {
          ...owners,
          lot: lot({
            amount: 300,
            bids: 2,
            team_id: "tb",
            deadline: "2026-12-16T10:00:30.000Z",
          }),
        },
        now,
      );
      expect(
        screen.getByRole("button", { name: "Bid 400 pts" }),
      ).toHaveProperty("disabled", true);
      expect(
        screen.getByText("The clock ran out for this player."),
      ).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("gets no button where only the auctioneer takes bids", () => {
    viewer.user = { id: "owner-a" };
    show({ lot: lot() });
    expect(screen.queryByRole("button", { name: /^Bid/ })).toBeNull();
    expect(screen.getByText(/The auctioneer takes the bids/)).toBeTruthy();
  });

  it("is not offered a bid for a team that is not theirs", () => {
    viewer.user = { id: "someone-else" };
    show({ ...owners, lot: lot() });
    expect(screen.queryByRole("button", { name: /^Bid/ })).toBeNull();
  });
});
