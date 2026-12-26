import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
/** Each document the tab follows, by table: a test pushes a change. */
const watching = new Map<
  string,
  (data: Record<string, unknown> | null) => void
>();
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    _id: string,
    handlers: { next: (data: Record<string, unknown> | null) => void },
  ) => {
    watching.set(table, handlers.next);
    return () => undefined;
  },
}));
const viewer = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("~/lib/auth", () => ({ useAuth: () => viewer }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("~/app/tournaments/auction-actions", () => ({
  copyAuctionSquads: vi.fn(),
  getAuctionRegistrations: vi.fn(),
  removeAuction: vi.fn(),
  resetAuctionBidding: vi.fn(),
  setUpAuction: vi.fn(),
  saveAuctionRules: vi.fn(),
}));
// Each part's own section is tested on its own: here, which one shows.
vi.mock("./categories-section", () => ({
  CategoriesSection: () => <p>The categories</p>,
}));
vi.mock("./teams-section", () => ({ TeamsSection: () => <p>The teams</p> }));
vi.mock("./pool-section", () => ({ PoolSection: () => <p>The pool</p> }));
vi.mock("./registrations-panel", () => ({
  RegistrationsPanel: () => <p>The registrations</p>,
}));
vi.mock("./auction-share-menu", () => ({ AuctionShareMenu: () => null }));

import {
  auctionData,
  lot,
  player,
  sale,
  T,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { toast } from "sonner";
import {
  copyAuctionSquads,
  getAuctionRegistrations,
  removeAuction,
} from "~/app/tournaments/auction-actions";
import type { AuctionRegistration } from "~/lib/auction/types";
import { runsTeam } from "~/lib/claims/on-device";
import { AuctionHub } from "./auction-hub";

function show(
  options: FixtureOptions,
  isOrganiser = true,
  runs: string[] = [],
) {
  return render(
    <AuctionHub
      tournamentId={T}
      tournamentName="Winter Cup"
      clubId={null}
      isOrganiser={isOrganiser}
      runs={runs}
      over={false}
      initial={auctionData(options)}
    />,
  );
}

const selected = () =>
  screen.getByRole("tab", { selected: true }).textContent?.trim();
const tab = (name: RegExp) => {
  const el = screen.getByRole("tab", { name });
  // Radix tabs choose on the pointer going down.
  fireEvent.mouseDown(el, { button: 0, ctrlKey: false });
  return el;
};

beforeEach(() => {
  window.history.replaceState(null, "", `/tournaments/${T}?tab=auction`);
});

// Whom an auction made is its organisers' to say yes for, who may run no team.
it("has Home ask an organiser from then on who says they are a player, and nobody else", () => {
  try {
    viewer.user = { id: "guest" };
    show({ status: "setup" }, false);
    viewer.user = { id: "org" };
    show({ status: "setup" });
    expect([runsTeam("guest"), runsTeam("org")]).toEqual([false, true]);
  } finally {
    viewer.user = null;
    localStorage.clear();
  }
});

describe("the organiser's Auction tab, in parts", () => {
  it("opens on the first step still to do, and the checklist leads to each", () => {
    show({ status: "setup", teams: [] });
    expect(selected()).toMatch(/^Teams/);
    expect(screen.getByText("The teams")).toBeTruthy();
    // The other parts wait behind their tabs.
    expect(screen.queryByText("The pool")).toBeNull();

    // Only what is still to do: a finished step is not listed.
    const list = screen.getByRole("list", {
      name: "Getting the auction ready",
    });
    expect(list.textContent).not.toMatch(/Rules/);

    tab(/^Rules/);
    fireEvent.click(screen.getByRole("button", { name: /^Teams: / }));
    expect(selected()).toMatch(/^Teams/);
    // Kept in the address, so a reload opens the same part.
    expect(new URL(window.location.href).searchParams.get("part")).toBe(
      "teams",
    );
  });

  it("still says when the pool is too small to fill the squads", () => {
    const data = auctionData({ status: "setup" });
    const [first] = data.pool!.players;
    render(
      <AuctionHub
        tournamentId={T}
        tournamentName="Winter Cup"
        clubId={null}
        isOrganiser
        runs={[]}
        over={false}
        initial={{ ...data, pool: { ...data.pool!, players: [first!] } }}
      />,
    );
    const row = screen.getByRole("button", {
      name: /^Players: 1 player: \d+ fill every team's smallest squad$/,
    });
    // No button beside the status names it: the row is there on a laptop too.
    expect(row.closest(".lg\\:hidden")).toBeNull();
    fireEvent.click(row);
    expect(selected()).toMatch(/^Players/);
  });

  it("stays on its part while the steps get done under it", () => {
    // No players yet: Players opens.
    const data = auctionData({ status: "setup" });
    render(
      <AuctionHub
        tournamentId={T}
        tournamentName="Winter Cup"
        clubId={null}
        isOrganiser
        runs={[]}
        over={false}
        initial={{ ...data, pool: { ...data.pool!, players: [] } }}
      />,
    );
    expect(selected()).toMatch(/^Players/);
    tab(/^Players/);
    // Players added (a dialog open on this part): the first step still to
    // do moves on, the part on screen does not.
    const { pool } = auctionData({
      status: "setup",
      more: [player("p5", "Esha Nair"), player("p6", "Farid Khan")],
    });
    act(() =>
      watching.get("auction_pool")!({
        ...pool!,
        version: pool!.version + 1,
      } as unknown as Record<string, unknown>),
    );
    expect(screen.getByRole("tab", { name: /^Players/ }).textContent).toMatch(
      /6/,
    );
    expect(selected()).toMatch(/^Players/);
  });

  it("opens on the part the address names", () => {
    window.history.replaceState(
      null,
      "",
      `/tournaments/${T}?tab=auction&part=registration`,
    );
    show({ status: "setup" });
    expect(selected()).toBe("Registration");
    expect(screen.getByText("The registrations")).toBeTruthy();
  });

  it("switches part from its tab, the rules among them", () => {
    show({ status: "live" });
    expect(selected()).toMatch(/^Teams/);
    tab(/^Rules/);
    expect(selected()).toBe("Rules");
    // Each rule is a line that opens it; the categories have their own part.
    const rules = within(screen.getByRole("list", { name: "Rules" }));
    fireEvent.click(rules.getByRole("button", { name: /^Who bids/ }));
    const dialog = screen.getByRole("dialog", { name: "Who bids" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    fireEvent.click(rules.getByRole("button", { name: /^Categories/ }));
    expect(selected()).toBe("Categories");
    expect(screen.getByText("The categories")).toBeTruthy();
  });

  it("only reads the rules while a player is on the block", () => {
    show({ status: "live", lot: lot() });
    tab(/^Rules/);
    const rules = within(screen.getByRole("list", { name: "Rules" }));
    expect(rules.queryByRole("button", { name: /^Who bids/ })).toBeNull();
    expect(screen.getByText(/Sell or pass the player on the block/)).toBeTruthy();
  });

  it("has Results once the bidding has started, and opens on them at the end", () => {
    show({ status: "setup" });
    expect(screen.queryByRole("tab", { name: "Results" })).toBeNull();
  });

  it("opens on the results once it is over", () => {
    show({ status: "finished" });
    expect(selected()).toBe("Results");
  });

  it("keeps the short page for everyone else: rules, teams and squads", () => {
    show({ status: "live" }, false);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("heading", { name: "Rules" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Teams" })).toBeTruthy();
  });
});

describe("whoever runs a team but not the auction", () => {
  const sales = [
    sale("p1", "Asha Rao", "ta", 400),
    sale("p2", "Bala Iyer", "tb", 200),
  ];

  it("copies its squad into the team, named", async () => {
    vi.mocked(copyAuctionSquads).mockResolvedValue({
      data: {
        added: 1,
        removed: 0,
        missing: [],
        team_ids: ["ta"],
        covered: 1,
        skipped: [],
      },
      error: null,
    });
    show({ status: "finished", sales }, false, ["ta", "elsewhere"]);
    expect(screen.getByText(/^You run Lions\. Copy its auction squad/)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Copy my team's squad" }),
    );
    expect(copyAuctionSquads).toHaveBeenCalledWith(T);
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalled());
  });

  it("is not offered that for a team with nobody, nor while somebody is up", () => {
    const copies = () => screen.queryByRole("button", { name: /^Copy my team/ });
    const nobody = show({ status: "live", sales: [sales[0]!] }, false, ["tb"]);
    expect(copies()).toBeNull();
    nobody.unmount();
    const bidding = show(
      { status: "live", sales: [sales[0]!], lot: lot({ player_id: "p3" }) },
      false,
      ["ta"],
    );
    expect(copies()).toBeNull();
    bidding.unmount();
    // Whoever runs none of them would be refused.
    show({ status: "finished", sales }, false);
    expect(copies()).toBeNull();
  });
});

describe("an auction set up by mistake", () => {
  const button = () => screen.queryByRole("button", { name: "Remove the auction" });
  const sent = (...status: AuctionRegistration["status"][]) =>
    vi.mocked(getAuctionRegistrations).mockResolvedValue({
      data: status.map((s, i) => ({ id: `n${i}`, status: s }) as AuctionRegistration),
      error: null,
    });

  it("can be removed before its start, once it was said what goes with it", async () => {
    sent("pending", "approved", "pending");
    let finish: (v: { data: true; error: null }) => void = () => undefined;
    vi.mocked(removeAuction).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    show({ status: "setup" });
    fireEvent.click(button()!);
    const question = await screen.findByRole("dialog", {
      name: "Remove the auction?",
    });
    expect(question).toHaveTextContent(
      "Its rules, the list of 4 players and 2 names sent in go with it. The teams and the players' own pages stay.",
    );
    expect(removeAuction).not.toHaveBeenCalled();
    fireEvent.click(within(question).getByRole("button", { name: "Remove" }));
    // On a weak signal it takes a while.
    expect(await screen.findByRole("button", { name: "Removing" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(removeAuction).toHaveBeenCalledWith(T);
    await act(async () => finish({ data: true, error: null }));
    expect(toast.success).toHaveBeenCalledWith("The auction is removed");
  });

  it("names only what there is", async () => {
    sent("rejected");
    const data = auctionData({ status: "setup" });
    render(
      <AuctionHub
        tournamentId={T}
        tournamentName="Winter Cup"
        clubId={null}
        isOrganiser
        runs={[]}
        over={false}
        initial={{ ...data, pool: { ...data.pool!, players: [] } }}
      />,
    );
    fireEvent.click(button()!);
    expect(await screen.findByText(/^Its rules go with it\./)).toBeTruthy();
  });

  it("stays once it has begun, and is no matter for anybody else", () => {
    const begun = show({});
    expect(button()).toBeNull();
    begun.unmount();
    show({ status: "setup" }, false);
    expect(button()).toBeNull();
  });
});
