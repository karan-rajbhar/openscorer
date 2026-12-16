import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    const teams = screen.getByRole("list", { name: "Teams and purses" });
    expect(teams.textContent).toMatch(/Lions.*1 of 4 players.*8,800 pts/);
    expect(teams.textContent).toMatch(/Tigers.*Holds the bid.*10,000 pts/);
    // Nothing to tap for someone only watching.
    expect(screen.queryByRole("button", { name: /^Bid/ })).toBeNull();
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

  it("bids for their own team at the next step", async () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    expect(
      screen.getByText(/Lions: 10,000 pts left, may bid up to 9,800 pts/),
    ).toBeTruthy();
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
