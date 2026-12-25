import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/app/tournaments/auction-actions", () => ({
  cancelAuctionOwnerInvite: vi.fn(),
  getAuctionTeamChoices: vi.fn(),
  getPendingAuctionOwners: vi.fn().mockResolvedValue({ data: [], error: null }),
  inviteAuctionOwner: vi.fn(),
  removeAuctionOwner: vi.fn(),
  setAuctionTeams: vi.fn(),
}));
vi.mock("~/app/tournaments/actions", () => ({
  createTournamentTeam: vi.fn(),
  registerTeamForTournament: vi.fn(),
}));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: { id: "org" }, loading: false }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
  cancelAuctionOwnerInvite,
  getAuctionTeamChoices,
  getPendingAuctionOwners,
  inviteAuctionOwner,
  removeAuctionOwner,
  setAuctionTeams,
} from "~/app/tournaments/auction-actions";
import {
  createTournamentTeam,
  registerTeamForTournament,
} from "~/app/tournaments/actions";
import { summarise } from "~/lib/auction/summary";
import {
  auctionData,
  lot,
  T,
  team,
  type FixtureOptions,
} from "./__fixtures__/auction";
import { TeamsSection } from "./teams-section";

const onEditRules = vi.fn();

function section(options: FixtureOptions) {
  const data = auctionData(options);
  return (
    <TeamsSection
      tournament={{ id: T, name: "Summer League" }}
      auction={data.auction!}
      summary={summarise(data.auction!, data.pool, data.results, data.live)}
      onEditRules={onEditRules}
    />
  );
}
const show = (options: FixtureOptions) => render(section(options));

beforeEach(() => onEditRules.mockReset());

describe("owners of the teams", () => {
  it("are added team by team where owners bid from their phones", () => {
    show({ status: "live", rules: { owner_bidding: true } });
    expect(
      screen.getByRole("button", { name: "Add owner for Lions" }),
    ).toBeTruthy();
  });

  it("leave the line under the team's name whole beside their button", () => {
    show({ status: "live", rules: { owner_bidding: true } });
    for (const line of screen.getAllByText(/ left$/)) {
      expect(line).toHaveClass("whitespace-normal");
    }
  });

  it("get a link to the auction itself when they are not here yet", async () => {
    vi.mocked(inviteAuctionOwner).mockResolvedValue({
      data: { status: "invited" },
      error: null,
    });
    show({ status: "setup", rules: { owner_bidding: true } });
    fireEvent.click(
      screen.getByRole("button", { name: "Add owner for Lions" }),
    );
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "ravi@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add owner" }));
    const message = await screen.findByLabelText("Invite message");
    expect(message).toHaveTextContent(
      `/tournaments/${T}/auction?invite=ravi@example.com and`,
    );
  });

  it("are asked by the address alone, however it was pasted", async () => {
    vi.mocked(inviteAuctionOwner).mockClear();
    vi.mocked(inviteAuctionOwner).mockResolvedValue({
      data: { status: "invited" },
      error: null,
    });
    show({ status: "setup", rules: { owner_bidding: true } });
    fireEvent.click(
      screen.getByRole("button", { name: "Add owner for Lions" }),
    );
    const type = (value: string) =>
      fireEvent.change(screen.getByLabelText("Email"), { target: { value } });
    const add = () =>
      fireEvent.click(screen.getByRole("button", { name: "Add owner" }));
    type("ravi@example");
    add();
    expect(screen.getByText("This is not a whole email address")).toBeTruthy();
    expect(inviteAuctionOwner).not.toHaveBeenCalled();

    type("Ravi <Ravi@Example.com>,");
    expect(screen.queryByText("This is not a whole email address")).toBeNull();
    add();
    expect(await screen.findByLabelText("Invite message")).toHaveTextContent(
      /sign in with Google using ravi@example\.com\.$/,
    );
    expect(inviteAuctionOwner).toHaveBeenCalledWith(
      T,
      "ta",
      "ravi@example.com",
    );
  });

  it("are asked about before one is taken out", async () => {
    vi.mocked(removeAuctionOwner).mockResolvedValue({ data: true, error: null });
    show({ status: "live", rules: { owner_bidding: true } });
    const remove = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Remove Owner from Lions" }),
      );
    remove();
    const question = await screen.findByRole("dialog", {
      name: "Remove Owner?",
    });
    expect(question).toHaveTextContent(
      "They can no longer bid for Lions. The players it has stay.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(removeAuctionOwner).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    remove();
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(removeAuctionOwner).toHaveBeenCalledWith(T, "ta", "owner-a"),
    );
  });

  it("stand there once, and go at once, where two organisers asked them", async () => {
    vi.mocked(getPendingAuctionOwners).mockResolvedValueOnce({
      data: ["i1", "i2"].map((invite_id) => ({
        invite_id,
        team_id: "ta",
        email: "ravi@example.com",
      })),
      error: null,
    });
    vi.mocked(cancelAuctionOwnerInvite).mockResolvedValue({
      data: true,
      error: null,
    });
    show({ status: "live", rules: { owner_bidding: true } });
    expect(await screen.findAllByText("ravi@example.com")).toHaveLength(1);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Cancel the invite of ravi@example.com",
      }),
    );
    await waitFor(() =>
      expect(
        vi.mocked(cancelAuctionOwnerInvite).mock.calls.map(([, id]) => id),
      ).toEqual(["i1", "i2"]),
    );
    await waitFor(() =>
      expect(screen.queryByText("ravi@example.com")).toBeNull(),
    );
  });

  it("are five at most, with those who were asked", async () => {
    vi.mocked(getPendingAuctionOwners).mockResolvedValueOnce({
      data: [1, 2, 3, 4].map((n) => ({
        invite_id: `i${n}`,
        team_id: "ta",
        email: `new${n}@example.com`,
      })),
      error: null,
    });
    show({ status: "live", rules: { owner_bidding: true } });
    await screen.findByText("new4@example.com");
    fireEvent.click(
      screen.getByRole("button", { name: "Add owner for Tigers" }),
    );
    const full = /A team has 5 owners at most, with those who were asked/;
    expect(screen.queryByText(full)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(
      screen.getByRole("button", { name: "Add owner for Lions" }),
    );
    expect(screen.getByText(full)).toBeTruthy();
  });

  it("are no longer waited for once they have signed in", async () => {
    vi.mocked(getPendingAuctionOwners).mockResolvedValueOnce({
      data: [{ invite_id: "i1", team_id: "tb", email: "ravi@example.com" }],
      error: null,
    });
    const rules = { owner_bidding: true };
    const { rerender } = show({ status: "live", rules });
    expect(await screen.findByText("Not signed in yet")).toBeTruthy();
    const teams = [
      team("ta", "Lions", "owner-a"),
      team("tb", "Tigers", "ravi"),
    ];
    rerender(section({ status: "live", rules, teams }));
    await waitFor(() =>
      expect(screen.queryByText("Not signed in yet")).toBeNull(),
    );
    expect(
      screen.getByRole("list", { name: "Owners of Tigers" }),
    ).toHaveTextContent("Owner");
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

  it("let owners bid between players while the auction runs", () => {
    show({ status: "live", rules: { owner_bidding: false } });
    expect(screen.getByRole("button", { name: "Let owners bid" })).toBeTruthy();
  });

  it("wait for the player on the block first", () => {
    show({ status: "live", rules: { owner_bidding: false }, lot: lot() });
    expect(screen.queryByRole("button", { name: "Let owners bid" })).toBeNull();
    expect(
      screen.getByText(/Sell or pass the player on the block, then let owners/),
    ).toBeTruthy();
  });

  it("say nothing once the auction has finished", () => {
    show({ status: "finished", rules: { owner_bidding: false } });
    expect(screen.queryByText(/Owners can bid for their team/)).toBeNull();
  });
});

describe("choosing the teams", () => {
  it("makes a new team in place and takes it into the auction", async () => {
    vi.mocked(getAuctionTeamChoices).mockResolvedValue({
      data: [{ id: "lions", name: "Lions", short_name: "LIO" }],
      error: null,
    });
    vi.mocked(createTournamentTeam).mockResolvedValue({
      team: { id: "hawks", name: "Hawks", short_name: "HAW" },
      status: "confirmed",
      error: null,
    });
    vi.mocked(setAuctionTeams).mockResolvedValue({ data: null, error: null } as never);
    show({ status: "setup" });
    fireEvent.click(screen.getByRole("button", { name: "Choose teams" }));
    await screen.findByLabelText(/Lions/);
    fireEvent.click(screen.getByRole("button", { name: "New team" }));
    fireEvent.change(screen.getByLabelText("Team name"), {
      target: { value: "Hawks" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));

    expect(await screen.findByLabelText(/Hawks/)).toBeChecked();
    expect(createTournamentTeam).toHaveBeenCalledWith(T, "Hawks", "HAW");
    fireEvent.click(screen.getByRole("button", { name: "Save teams" }));
    await waitFor(() => expect(setAuctionTeams).toHaveBeenCalled());
    expect(vi.mocked(setAuctionTeams).mock.calls[0]![1]).toContain("hawks");
  });

  it("enters a team it had made when the form is sent again, not a second one", async () => {
    const team = { id: "hawks", name: "Hawks", short_name: "HAW" };
    vi.mocked(createTournamentTeam).mockClear();
    vi.mocked(createTournamentTeam).mockResolvedValue({ team, error: "No signal" });
    vi.mocked(registerTeamForTournament).mockResolvedValue({
      success: true,
      status: "confirmed",
    });
    show({ status: "setup" });
    fireEvent.click(screen.getByRole("button", { name: "Choose teams" }));
    await screen.findByLabelText(/Lions/);
    fireEvent.click(screen.getByRole("button", { name: "New team" }));
    fireEvent.change(screen.getByLabelText("Team name"), {
      target: { value: "Hawks" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    expect(await screen.findByText("No signal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    expect(await screen.findByLabelText(/Hawks/)).toBeChecked();
    expect(createTournamentTeam).toHaveBeenCalledTimes(1);
    expect(registerTeamForTournament).toHaveBeenCalledWith(T, "hawks");
  });

  const inTournament = (...names: Array<[id: string, name: string]>) =>
    vi.mocked(getAuctionTeamChoices).mockResolvedValue({
      data: names.map(([id, name]) => ({ id, name, short_name: null })),
      error: null,
    });
  const saved = async () => {
    vi.mocked(setAuctionTeams).mockClear();
    const save = screen.getByRole("button", { name: "Save teams" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(setAuctionTeams).toHaveBeenCalled());
    return vi.mocked(setAuctionTeams).mock.calls[0]![1];
  };

  it("saves without a team that has left the tournament, and says that it goes", async () => {
    // The server takes none of them with one the tournament has not.
    inTournament(["ta", "Lions"], ["tc", "Hawks"]);
    show({ status: "setup" });
    fireEvent.click(screen.getByRole("button", { name: "Choose teams" }));
    fireEvent.click(await screen.findByLabelText("Hawks"));
    expect(
      screen.getByText(
        "Tigers is no longer in the tournament and leaves the auction.",
      ),
    ).toBeTruthy();
    expect(await saved()).toEqual(["ta", "tc"]);
  });

  it("saves what was ticked here over the teams the auction has by then", async () => {
    inTournament(["ta", "Lions"], ["tb", "Tigers"], ["tc", "Hawks"]);
    const page = show({ status: "setup" });
    fireEvent.click(screen.getByRole("button", { name: "Choose teams" }));
    fireEvent.click(await screen.findByLabelText("Hawks"));
    // Another organiser takes the Tigers out and makes the Kites meanwhile.
    inTournament(["ta", "Lions"], ["tb", "Tigers"], ["tc", "Hawks"], ["td", "Kites"]);
    page.rerender(
      section({ status: "setup", teams: [team("ta", "Lions"), team("td", "Kites")] }),
    );
    // New in the tournament, and not gone from it.
    expect(screen.queryByText(/no longer in the tournament/)).toBeNull();
    expect(await saved()).toEqual(["ta", "tc", "td"]);
  });
});
