import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
/** Each document the board follows, by table: a test pushes a change. */
const watching = new Map<
  string,
  (data: Record<string, unknown> | null) => void
>();
/** Tells the board how its line to the server is. */
let line: (status: string) => void = () => undefined;
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    _id: string,
    handlers: {
      next: (data: Record<string, unknown> | null) => void;
      status?: typeof line;
    },
  ) => {
    watching.set(table, handlers.next);
    if (handlers.status) line = handlers.status;
    return () => undefined;
  },
}));
const triggerHaptic = vi.fn();
vi.mock("~/lib/haptics", () => ({
  triggerHaptic: (...args: unknown[]) => triggerHaptic(...args),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const sendAuctionCommand = vi.fn();
vi.mock("./send-command", () => ({
  sendAuctionCommand: (...args: unknown[]) => sendAuctionCommand(...args),
}));
const viewer = {
  user: null as { id: string; email?: string } | null,
  loading: false,
  signOut: vi.fn().mockResolvedValue(undefined),
};
vi.mock("~/lib/auth", () => ({ useAuth: () => viewer }));
vi.mock("~/lib/sign-in", () => ({
  useSignInHref: () => "/auth/login?redirect=%2Ftournaments%2Fx%2Fauction",
}));

import {
  auctionData,
  lot,
  player,
  sale,
  T,
  team,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { clearShortlists, shortlistOf } from "~/lib/auction/shortlist";
import { useTaskScreenStore } from "~/lib/stores/useTaskScreenStore";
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
  triggerHaptic.mockReset();
  clearShortlists();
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
    const teams = screen.getByRole("list", { name: "Teams" });
    expect(teams.textContent).toMatch(/Lions.*1 of 4 players.*8,800 pts/);
    expect(teams.textContent).toMatch(/Tigers.*Holds the bid.*10,000 pts/);
    // A team is on the board once: its squad opens in its own row.
    const lions = within(teams).getByRole("list", { name: "Lions's squad" });
    expect(lions.closest("details")!.open).toBe(false);
    expect(lions.textContent).toMatch(/Dev Patel.*1,200 pts/);
    expect(
      within(teams).queryByRole("list", { name: "Tigers's squad" }),
    ).toBeNull();
    // Nothing to tap for someone only watching.
    expect(screen.queryByRole("button", { name: /^Bid/ })).toBeNull();
  });

  it("shows a team's whole name on a narrow phone, as two may begin alike", () => {
    show({
      teams: [
        team("ta", "Metropolitan Strikers"),
        team("tb", "Metropolitan Thunder"),
      ],
      sales: [sale("p4", "Dev Patel", "ta", 1_200)],
    });
    const teams = within(screen.getByRole("list", { name: "Teams" }));
    for (const name of ["Metropolitan Strikers", "Metropolitan Thunder"]) {
      expect(teams.getByText(name)).toHaveClass("whitespace-normal");
    }
  });

  it("shows who the player is, their photo and their figures", () => {
    show({ lot: lot() });
    const card = screen.getByRole("region", { name: "On the block" });
    expect(within(card).getByText("All-rounder")).toBeTruthy();
    const figures = within(card).getByRole("group", {
      name: "Career figures",
    });
    expect(figures.textContent).toBe("Matches12Runs340Wickets9Strike rate131");
    // The rest one tap away inside the same card, each figure once.
    const fold = within(card).getByText("All figures").closest("details")!;
    expect(fold.open).toBe(false);
    expect(fold.textContent).toMatch(/Bowling.*Economy7/);
    expect(fold.textContent).not.toMatch(/Runs340/);
    // The name opens their whole profile in a tab of its own.
    const name = within(card).getByRole("link", { name: /^Asha Rao/ });
    expect(name).toHaveAttribute("href", "/players/p1");
    expect(name).toHaveAttribute("target", "_blank");
  });

  it("says so for a player with no matches yet", () => {
    show({ lot: lot({ player_id: "p2", name: "Bala Iyer" }) });
    const card = screen.getByRole("region", { name: "On the block" });
    expect(within(card).getByText("No matches on OpenScorer yet")).toBeTruthy();
    expect(within(card).queryByText("All figures")).toBeNull();
  });

  it("says so while the line is down, as the price may be old by then", () => {
    show({ lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    const note = () => screen.queryByText(/^Reconnecting to the auction/);
    expect(note()).toBeNull();
    act(() => line("connecting"));
    expect(note()?.closest("[role=status]")).toBeTruthy();
    act(() => line("connected"));
    expect(note()).toBeNull();
    act(() => line("error"));
    expect(note()).toBeTruthy();
  });

  it("says so before the auction starts", () => {
    show({ status: "setup" });
    expect(
      screen.getByText(
        /The auction has not started\. 2 teams will have 10,000 pts each/,
      ),
    ).toBeTruthy();
  });

  it("says one size of squad where every team has the same", () => {
    show({ status: "setup", rules: { min_squad: 4 } });
    expect(screen.getByText(/each for squads of 4\.$/)).toBeTruthy();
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

  it("tells someone signed in on another account which one it is", () => {
    viewer.user = { id: "someone", email: "me@example.org" };
    show({ rules: { owner_bidding: true }, lot: lot() });
    expect(screen.getByText("me@example.org")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Use another account" }),
    ).toBeTruthy();
  });

  it("says players never brought up were not auctioned once it is over", () => {
    show({
      status: "finished",
      rules: { owner_bidding: true },
      sales: [sale("p4", "Dev Patel", "ta", 1_200)],
    });
    expect(screen.getByText(/3 not auctioned/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "sign in" })).toBeNull();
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
    within(screen.getByRole("region", { name: "Your team" }))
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
    expect(screen.getByText(/Your squad so far: 1 player\./)).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "Other amount" }));
    fireEvent.change(screen.getByLabelText(/^Bid \(/), {
      target: { value: "1,000" },
    });
    expect(
      screen.getByText(
        "If Lions wins at this price: 9,000 pts left, and up to 9,000 pts for the next player.",
      ),
    ).toBeTruthy();
  });

  it("has the Bid in a bar of its own, with what a win would leave", () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    const bar = within(screen.getByRole("region", { name: "Your bid" }));
    expect(bar.getByText("Lions")).toBeTruthy();
    expect(bar.getByRole("button", { name: "Bid 400 pts" })).toBeTruthy();
    expect(bar.getByText("If you win: 9,600 pts left · 1 of 4")).toBeTruthy();
    expect(bar.getByRole("button", { name: "Other amount" })).toBeTruthy();
  });

  it("has who is up, the price and whose it is in the bar", () => {
    viewer.user = { id: "owner-a" };
    const bar = () => screen.getByRole("region", { name: "Your bid" });
    const first = show({ ...owners, lot: lot() });
    expect(bar()).toHaveTextContent("Asha RaoBase price 200 pts · no bid yet");
    first.unmount();
    const theirs = show({
      ...owners,
      lot: lot({ amount: 300, bids: 2, team_id: "tb" }),
    });
    expect(bar()).toHaveTextContent("Asha Rao300 pts · Tigers");
    expect(within(bar()).getByText("Bids are final.")).toBeTruthy();
    theirs.unmount();
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "ta" }) });
    expect(bar()).toHaveTextContent("Asha Rao300 pts · your bid");
  });

  it("takes the phone's tab bar away while they may bid, between players too", () => {
    viewer.user = { id: "owner-a" };
    const view = show({
      ...owners,
      lot: lot({ amount: 300, bids: 2, team_id: "tb" }),
    });
    expect(useTaskScreenStore.getState().held).toBe(1);
    view.unmount();
    expect(useTaskScreenStore.getState().held).toBe(0);
    show({ ...owners, sales: [sale("p4", "Dev Patel", "ta", 1_200)] });
    expect(useTaskScreenStore.getState().held).toBe(1);
  });

  it("leaves the tab bar to anyone who does not bid", () => {
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    expect(useTaskScreenStore.getState().held).toBe(0);
  });

  it("says in the bar why a bid did not go in, not in a toast", async () => {
    viewer.user = { id: "owner-a" };
    sendAuctionCommand.mockResolvedValue({
      ok: false,
      code: "stale",
      message: "The auction moved on before this arrived",
    });
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    fireEvent.click(screen.getByRole("button", { name: "Bid 400 pts" }));
    const bar = within(screen.getByRole("region", { name: "Your bid" }));
    expect(await bar.findByRole("alert")).toHaveTextContent(
      "The auction moved on before this arrived",
    );
    const { toast } = await import("sonner");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens another amount for that team, with quick amounts", () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    fireEvent.click(screen.getByRole("button", { name: "Other amount" }));
    const dialog = within(screen.getByRole("dialog"));
    // A jump in one tap: the next bid, then one, two and four steps on.
    const quick = within(dialog.getByRole("group", { name: "Quick amounts" }));
    expect(quick.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "400 pts",
      "500 pts",
      "600 pts",
      "800 pts",
    ]);
    fireEvent.click(quick.getByRole("button", { name: "600 pts" }));
    expect(dialog.getByRole("textbox")).toHaveValue("600");
    expect(dialog.getByRole("button", { name: "Bid 600 pts" })).toBeTruthy();
  });

  it("says over the window why another amount did not go in", async () => {
    viewer.user = { id: "owner-a" };
    sendAuctionCommand.mockResolvedValue({
      ok: false,
      code: "stale",
      message: "The auction moved on before this arrived",
    });
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "tb" }) });
    fireEvent.click(screen.getByRole("button", { name: "Other amount" }));
    fireEvent.click(screen.getByRole("button", { name: "Bid 400 pts" }));
    const { toast } = await import("sonner");
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "The auction moved on before this arrived",
      ),
    );
    // Not in the bar behind it, and it stays for another try.
    expect(screen.queryByText(/^The auction moved on/)).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("says in the bar what a sale now would leave while holding the bid", () => {
    viewer.user = { id: "owner-a" };
    show({ ...owners, lot: lot({ amount: 300, bids: 2, team_id: "ta" }) });
    const bar = within(screen.getByRole("region", { name: "Your bid" }));
    expect(bar.getByText("If sold now: 9,700 pts left · 1 of 4")).toBeTruthy();
  });

  it("shows the team at a glance between players, and no bar", () => {
    viewer.user = { id: "owner-a" };
    show({
      ...owners,
      sales: [sale("p4", "Dev Patel", "ta", 1_200)],
    });
    expect(screen.queryByRole("region", { name: "Your bid" })).toBeNull();
    const team = within(screen.getByRole("region", { name: "Your team" }));
    expect(team.getByText("8,800 pts")).toBeTruthy();
    expect(
      team.getByText(/1 of 4 players · up to 8,800 pts for the next player/),
    ).toBeTruthy();
  });

  it("is told at once, with a buzz, when another team goes past them", () => {
    viewer.user = { id: "owner-a" };
    const options = {
      ...owners,
      lot: lot({ amount: 300, bids: 2, team_id: "ta" }),
    };
    show(options);
    expect(screen.queryByText(/Outbid by/)).toBeNull();
    // Tigers bid 400 on the same player.
    const live = auctionData(options).live!;
    act(() =>
      watching.get("auction_live")!({
        ...live,
        lot: { ...live.lot!, amount: 400, bids: 3, team_id: "tb" },
        rev: live.rev + 1,
        version: live.version + 1,
      }),
    );
    const bar = within(screen.getByRole("region", { name: "Your bid" }));
    expect(bar.getByRole("status")).toHaveTextContent(
      "Outbid by Tigers at 400 pts",
    );
    expect(triggerHaptic).toHaveBeenCalledTimes(1);
    expect(bar.getByRole("button", { name: "Bid 500 pts" })).toBeTruthy();
  });

  it("is told who holds it now when a third team goes past", () => {
    viewer.user = { id: "owner-a" };
    const options = {
      ...owners,
      teams: [
        team("ta", "Lions", "owner-a"),
        team("tb", "Tigers"),
        team("tc", "Bears"),
      ],
      lot: lot({ amount: 300, bids: 2, team_id: "ta" }),
    };
    show(options);
    const live = auctionData(options).live!;
    const push = (team_id: string, amount: number, n: number) =>
      act(() =>
        watching.get("auction_live")!({
          ...live,
          lot: { ...live.lot!, amount, bids: 2 + n, team_id },
          rev: live.rev + n,
          version: live.version + n,
        }),
      );
    push("tb", 400, 1);
    push("tc", 500, 2);
    const bar = within(screen.getByRole("region", { name: "Your bid" }));
    expect(bar.getByRole("status")).toHaveTextContent(
      "Outbid by Bears at 500 pts",
    );
  });

  it("is told when the player is theirs", () => {
    viewer.user = { id: "owner-a" };
    show({
      ...owners,
      sales: [sale("p4", "Dev Patel", "ta", 1_200)],
      last: {
        seq: 1,
        player_id: "p4",
        name: "Dev Patel",
        outcome: "sold",
        team_id: "ta",
        price: 1_200,
        at: "2026-12-16T10:00:00.000Z",
      },
    });
    expect(screen.getByText("You won Dev Patel for 1,200 pts")).toBeTruthy();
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

  it("is told in the bar too that the line is down, not that the time is up", () => {
    vi.useFakeTimers();
    try {
      const now = Date.now();
      viewer.user = { id: "owner-a" };
      show(
        {
          ...owners,
          rules: { ...owners.rules, auto_close: true },
          lot: lot({
            amount: 300,
            bids: 2,
            team_id: "tb",
            deadline: new Date(now + 5_000).toISOString(),
          }),
        },
        now,
      );
      const bar = screen.getByRole("region", { name: "Your bid" });
      expect(bar).toHaveTextContent("5s");
      act(() => line("connecting"));
      expect(bar).toHaveTextContent("Reconnecting");
      expect(bar).not.toHaveTextContent("5s");
      // Others may have bid on meanwhile: the server knows.
      act(() => vi.advanceTimersByTime(10_000));
      expect(bar).not.toHaveTextContent("The clock ran out");
      expect(screen.getByRole("button", { name: "Bid 400 pts" })).toBeEnabled();
      expect(sendAuctionCommand).not.toHaveBeenCalled();
      act(() => line("connected"));
      expect(bar).toHaveTextContent("0s");
      expect(bar).toHaveTextContent("The clock ran out for this player.");
    } finally {
      vi.useRealTimers();
    }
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

  describe("their shortlist", () => {
    const star = (name: string) =>
      screen.getAllByRole("button", { name: `Shortlist ${name}` })[0]!;
    const list = () => screen.queryByRole("list", { name: "Your shortlist" });
    /** The next change of the live auction, as every phone gets it. */
    const push = (options: FixtureOptions, rev: number) => {
      const live = auctionData(options).live!;
      act(() =>
        watching.get("auction_live")!({
          ...live,
          rev: live.rev + rev,
          version: live.version + rev,
        }),
      );
    };

    it("is marked with a star, before the start too, on their phone alone", () => {
      viewer.user = { id: "owner-a" };
      show({ ...owners, status: "setup" });
      expect(list()).toBeNull();
      expect(screen.getByText(/only you see your shortlist/)).toBeTruthy();
      fireEvent.click(star("Bala Iyer"));
      expect(star("Bala Iyer")).toHaveAttribute("aria-pressed", "true");
      expect(list()).toHaveTextContent("Bala Iyer");
      expect(shortlistOf(T)).toEqual(["p2"]);
      expect(sendAuctionCommand).not.toHaveBeenCalled();
      // The mark comes off from the list itself.
      fireEvent.click(
        within(list()!).getByRole("button", { name: "Shortlist Bala Iyer" }),
      );
      expect(list()).toBeNull();
    });

    it("says what became of each player on it", () => {
      viewer.user = { id: "owner-a" };
      const first = show({ ...owners });
      for (const name of ["Bala Iyer", "Chetan Shah", "Dev Patel"]) {
        fireEvent.click(star(name));
      }
      first.unmount();
      show({
        ...owners,
        unsold: ["p3"],
        sales: [sale("p4", "Dev Patel", "tb", 1_200)],
      });
      const rows = within(list()!)
        .getAllByRole("listitem")
        .map((row) => row.textContent);
      expect(rows[0]).toMatch(/Bala Iyer.*200 pts/);
      expect(rows[1]).toMatch(/Chetan Shah.*Unsold so far/);
      expect(rows[2]).toMatch(/Dev Patel.*1,200 pts.*TIG/);
      expect(screen.getByText("1 to come · 1 unsold · 1 sold")).toBeTruthy();
    });

    it("buzzes once when a player on it comes up, and the card says so", () => {
      viewer.user = { id: "owner-a" };
      show({ ...owners });
      fireEvent.click(star("Bala Iyer"));
      const bala = lot({ seq: 2, player_id: "p2", name: "Bala Iyer" });
      push({ ...owners, lot: bala }, 1);
      expect(triggerHaptic).toHaveBeenCalledTimes(1);
      const card = screen.getByRole("region", { name: "On the block" });
      expect(within(card).getByText("On your shortlist")).toBeTruthy();
      push(
        { ...owners, lot: { ...bala, amount: 200, bids: 1, team_id: "tb" } },
        2,
      );
      expect(triggerHaptic).toHaveBeenCalledTimes(1);
      // Someone they did not mark: nothing.
      push({ ...owners, lot: lot({ seq: 3 }) }, 3);
      expect(triggerHaptic).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("On your shortlist")).toBeNull();
    });

    it("is not offered to someone only watching", () => {
      viewer.user = { id: "someone-else" };
      show({ ...owners });
      expect(screen.queryByRole("button", { name: /^Shortlist/ })).toBeNull();
      expect(screen.queryByText(/your shortlist/i)).toBeNull();
    });
  });
});

describe("an owner's tap while the price moves", () => {
  const options: FixtureOptions = {
    rules: { owner_bidding: true },
    teams: [
      team("ta", "Lions", "owner-a"),
      team("tb", "Tigers"),
      team("tc", "Bears"),
    ],
    lot: lot({ amount: 300, bids: 2, team_id: "tb" }),
  };
  /** The state after the one on show, as it comes to every phone. */
  const push = (next: ReturnType<typeof lot>, by = 1) => {
    const live = auctionData({ ...options, lot: next }).live!;
    act(() =>
      watching.get("auction_live")!({
        ...live,
        rev: live.rev + by,
        version: live.version + by,
      }),
    );
  };
  const rivalBids = () => push(lot({ amount: 400, bids: 3, team_id: "tc" }));
  const key = (name: string) => screen.getByRole("button", { name });
  const later = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const note = () =>
    within(screen.getByRole("region", { name: "Your bid" })).queryByText(
      /Tap again/,
    );

  beforeEach(() => {
    viewer.user = { id: "owner-a" };
    vi.useFakeTimers();
  });
  afterEach(() => void vi.useRealTimers());

  it("sends nothing when a rival's bid lands under the finger", () => {
    show(options);
    fireEvent.pointerDown(key("Bid 400 pts"));
    rivalBids();
    fireEvent.click(key("Bid 500 pts"));
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    expect(note()).toHaveTextContent("Now 500 pts. Tap again");
    expect(note()).toHaveAttribute("role", "alert");
    // Read by now: the next tap is a bid at what the button says.
    later(400);
    fireEvent.pointerDown(key("Bid 500 pts"));
    fireEvent.click(key("Bid 500 pts"));
    expect(sendAuctionCommand.mock.calls).toEqual([
      [T, { type: "bid", team_id: "ta", amount: 500 }, 8],
    ]);
    expect(note()).toBeNull();
  });

  it("counts a quick tap from the moment the price could be read", () => {
    show(options);
    rivalBids();
    later(399);
    fireEvent.pointerDown(key("Bid 500 pts"));
    fireEvent.click(key("Bid 500 pts"));
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    later(1);
    fireEvent.pointerDown(key("Bid 500 pts"));
    fireEvent.click(key("Bid 500 pts"));
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);
  });

  it("gives another player longer, and names them", () => {
    show(options);
    fireEvent.pointerDown(key("Bid 400 pts"));
    push(lot({ seq: 2, player_id: "p2", name: "Bala Iyer" }), 2);
    fireEvent.click(key("Bid 200 pts"));
    expect(note()).toHaveTextContent("Now Bala Iyer, 200 pts. Tap again");
    later(400);
    fireEvent.click(key("Bid 200 pts"));
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    later(300);
    fireEvent.click(key("Bid 200 pts"));
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);
  });

  it("holds for the keyboard, and for a tap without a finger (a screen reader)", () => {
    show(options);
    // The space bar bids as it comes up; held down, it came down once.
    fireEvent.keyDown(key("Bid 400 pts"), { key: " " });
    rivalBids();
    later(500);
    fireEvent.keyDown(key("Bid 500 pts"), { key: " ", repeat: true });
    fireEvent.click(key("Bid 500 pts"));
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    push(lot({ amount: 500, bids: 4, team_id: "tb" }), 2);
    fireEvent.click(key("Bid 600 pts"));
    expect(sendAuctionCommand).not.toHaveBeenCalled();
    later(400);
    fireEvent.click(key("Bid 600 pts"));
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);
  });

  it("takes no other key for a finger: without one, only the wait counts", () => {
    show(options);
    // Going through the bar with Tab presses nothing.
    fireEvent.keyDown(key("Other amount"), { key: "Tab" });
    rivalBids();
    later(400);
    fireEvent.click(key("Bid 500 pts"));
    expect(sendAuctionCommand).toHaveBeenCalledTimes(1);
  });

  it("bids again once passed, also while the first bid has no answer", () => {
    sendAuctionCommand.mockReturnValue(new Promise(() => undefined));
    show(options);
    fireEvent.click(key("Bid 400 pts"));
    expect(screen.getByRole("button", { name: /^Bid/ })).toBeDisabled();
    rivalBids();
    later(400);
    fireEvent.pointerDown(key("Bid 500 pts"));
    fireEvent.click(key("Bid 500 pts"));
    expect(sendAuctionCommand.mock.calls[1]).toEqual([
      T,
      { type: "bid", team_id: "ta", amount: 500 },
      8,
    ]);
  });

  it("closes another amount with the player it was opened for", () => {
    show(options);
    fireEvent.click(key("Other amount"));
    fireEvent.change(screen.getByLabelText(/^Bid \(/), {
      target: { value: "1,000" },
    });
    // A bid on the same player leaves it open, with what was typed.
    rivalBids();
    expect(screen.getByRole("textbox")).toHaveValue("1,000");
    push(lot({ seq: 2, player_id: "p2", name: "Bala Iyer" }), 2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a long list of players still to come", () => {
  it("can be searched by name", () => {
    show({
      more: Array.from({ length: 8 }, (_, i) =>
        player(`m${i}`, `Extra ${String.fromCharCode(65 + i)}`),
      ),
    });
    const list = screen.getByRole("list", { name: "Players still to come" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(12);
    const search = screen.getByLabelText("Find a player still to come");
    fireEvent.change(search, { target: { value: "bala" } });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.change(search, { target: { value: "zz" } });
    expect(screen.getByText(/Nobody still to come matches/)).toBeTruthy();
  });

  it("keeps the search while it is in use, as the list gets short", () => {
    const more = Array.from({ length: 5 }, (_, i) =>
      player(`m${i}`, `Extra ${String.fromCharCode(65 + i)}`),
    );
    show({ more });
    const search = () => screen.getByLabelText("Find a player still to come");
    const names = () =>
      within(
        screen.getByRole("list", { name: "Players still to come" }),
      ).getAllByRole("listitem").length;
    fireEvent.change(search(), { target: { value: "extra a" } });
    expect(names()).toBe(1);
    // The ninth player comes up: eight are left, which fit a screen.
    const live = auctionData({ more, lot: lot() }).live!;
    act(() =>
      watching.get("auction_live")!({
        ...live,
        rev: live.rev + 1,
        version: live.version + 1,
      }),
    );
    expect(names()).toBe(1);
    fireEvent.change(search(), { target: { value: "" } });
    expect(names()).toBe(8);
  });

  it("has no search when it fits a screen", () => {
    show();
    expect(screen.queryByLabelText("Find a player still to come")).toBeNull();
  });
});
