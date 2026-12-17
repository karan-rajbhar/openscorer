import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/app/tournaments/auction-actions", () => ({
  cancelAuctionOwnerInvite: vi.fn(),
  getAuctionTeamChoices: vi.fn(),
  getPendingAuctionOwners: vi.fn().mockResolvedValue({ data: [], error: null }),
  inviteAuctionOwner: vi.fn(),
  removeAuctionOwner: vi.fn(),
  setAuctionTeams: vi.fn(),
}));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: { id: "org" }, loading: false }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { summarise } from "~/lib/auction/summary";
import { auctionData, T, type FixtureOptions } from "./__fixtures__/auction";
import { TeamsSection } from "./teams-section";

const onEditRules = vi.fn();

function show(options: FixtureOptions) {
  const data = auctionData(options);
  render(
    <TeamsSection
      tournament={{ id: T, name: "Summer League" }}
      auction={data.auction!}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
      onEditRules={onEditRules}
    />,
  );
}

beforeEach(() => onEditRules.mockReset());

describe("owners of the teams", () => {
  it("are added team by team where owners bid from their phones", () => {
    show({ status: "live", rules: { owner_bidding: true } });
    expect(
      screen.getByRole("button", { name: "Add owner for Lions" }),
    ).toBeTruthy();
  });

  it("say how to let owners bid before the start", () => {
    show({ status: "setup", rules: { owner_bidding: false } });
    expect(screen.queryByRole("button", { name: /Add owner/ })).toBeNull();
    expect(
      screen.getByText(/Owners can bid for their team from their own phones/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Let owners bid" }));
    expect(onEditRules).toHaveBeenCalled();
  });

  it("say to pause first while the auction runs", () => {
    show({ status: "live", rules: { owner_bidding: false } });
    expect(screen.queryByRole("button", { name: "Let owners bid" })).toBeNull();
    expect(
      screen.getByText(/Pause the auction, then let owners bid in its rules/),
    ).toBeTruthy();
  });

  it("say nothing once the auction has finished", () => {
    show({ status: "finished", rules: { owner_bidding: false } });
    expect(screen.queryByText(/Owners can bid for their team/)).toBeNull();
  });
});
