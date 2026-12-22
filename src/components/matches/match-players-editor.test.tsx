import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/app/matches/mutations", () => ({
  replacePlayerInMatch: vi.fn(),
  removeReplacedPlayer: vi.fn(),
}));
vi.mock("~/app/teams/actions", () => ({
  addExistingPlayerQuick: vi.fn(),
  createPlayerQuick: vi.fn(),
  removePlayerFromTeam: vi.fn(),
}));
vi.mock("~/lib/player-lookup", () => ({ lookUpPlayers: vi.fn() }));

import {
  removeReplacedPlayer,
  replacePlayerInMatch,
} from "~/app/matches/mutations";
import {
  addExistingPlayerQuick,
  createPlayerQuick,
  removePlayerFromTeam,
} from "~/app/teams/actions";
import { lookUpPlayers } from "~/lib/player-lookup";
import { makeMatch } from "~/test/factories";
import { MatchPlayersEditor } from "./match-players-editor";

const squad = (team: string, names: [string, string][]) =>
  names.map(([id, name]) => ({
    id: `${team}-${id}`,
    team_id: team,
    user_id: id,
    user: { id, full_name: name, username: id === "ravi" ? "ravi_k" : null },
  }));

const match = makeMatch({
  id: "m1",
  team1_id: "t1",
  team2_id: "t2",
  team1: {
    id: "t1",
    name: "Lions",
    team_players: squad("t1", [
      ["rahul", "Rahul Sharma"],
      ["ravi", "Ravi Kumar"],
    ]),
  },
  team2: {
    id: "t2",
    name: "Tigers",
    team_players: squad("t2", [["dev", "Dev Patel"]]),
  },
  innings: [
    {
      id: "i1",
      match_id: "m1",
      innings_number: 1,
      team_id: "t1",
      batting_performances: [
        { user_id: "rahul", runs_scored: 34, balls_faced: 22, is_out: true },
      ],
      bowling_performances: [
        { user_id: "dev", wickets_taken: 1, runs_conceded: 30 },
      ],
      fall_of_wickets: [],
    },
  ],
} as never);

describe("Players page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lookUpPlayers).mockResolvedValue({ players: [], more: false });
    vi.mocked(replacePlayerInMatch).mockResolvedValue({
      success: true,
      error: null,
    });
  });

  it("lists each team's players with what they did, and Replace beside each", () => {
    render(<MatchPlayersEditor match={match} />);
    expect(screen.getByRole("heading", { name: "Lions" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tigers" })).toBeInTheDocument();
    expect(screen.getByText("34 (22)")).toBeInTheDocument();
    expect(screen.getByText("1/30")).toBeInTheDocument();
    // Ravi has no part in the match: not among those who played (nothing to
    // replace), only listed as in the squad.
    expect(screen.queryByRole("button", { name: "Replace Ravi Kumar" })).toBeNull();
    expect(screen.getByText("Did not play in this match")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Replace Rahul Sharma" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("replaces an out batter in place, under their row, without a dialog", async () => {
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Rahul Sharma" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const choices = screen.getByRole("radiogroup", {
      name: "Who really played instead of Rahul Sharma?",
    });
    expect(within(choices).queryByRole("radio", { name: /Rahul/ })).toBeNull();
    fireEvent.click(within(choices).getByRole("radio", { name: /Ravi Kumar/ }));
    expect(
      screen.getByText(/Rahul Sharma's 34 runs in this match move to Ravi Kumar/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    await waitFor(() =>
      expect(replacePlayerInMatch).toHaveBeenCalledWith("m1", "rahul", "ravi"),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("adds the player who really played to the squad when they are not in it", async () => {
    vi.mocked(createPlayerQuick).mockResolvedValue({
      data: { user_id: "sam", full_name: "Sam Khan" },
      error: null,
    } as never);
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Dev Patel" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Sam Khan" },
    });
    const add = screen.getByRole("button", { name: /Add .Sam Khan. as a new player to Tigers/ });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    await waitFor(() =>
      expect(createPlayerQuick).toHaveBeenCalledWith("t2", "Sam Khan", "m1"),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    await waitFor(() =>
      expect(replacePlayerInMatch).toHaveBeenCalledWith("m1", "dev", "sam"),
    );
  });

  it("finds the squad player by @username and says which one they are", async () => {
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Rahul Sharma" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "@ravi_k" },
    });
    const row = screen.getByRole("radio", { name: /Ravi Kumar/ });
    expect(row).toHaveTextContent("@ravi_k");
    // A username finds a player; it is not a new player's name.
    await waitFor(() => expect(screen.queryByText(/Looking for/)).toBeNull());
    expect(screen.queryByRole("button", { name: /Add .@ravi_k./ })).toBeNull();
  });

  it("lists a squad player the search found even if the row has no username", async () => {
    vi.mocked(lookUpPlayers).mockResolvedValue({
      players: [{ id: "ravi", name: "Ravi Kumar", username: "another_handle" }],
      more: false,
    });
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Rahul Sharma" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "@another_handle" },
    });
    expect(
      await screen.findByRole("radio", { name: /Ravi Kumar/ }),
    ).toBeInTheDocument();
  });

  it("says why someone already in the match cannot replace, instead of hiding them", async () => {
    vi.mocked(lookUpPlayers).mockResolvedValue({
      players: [{ id: "dev", name: "Dev Patel", username: "dev", matches: 9 }],
      more: false,
    });
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Rahul Sharma" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Dev" },
    });
    const found = await screen.findByRole("button", { name: /^Dev Patel/ });
    expect(found).toBeDisabled();
    expect(found).toHaveTextContent("Already in this match");
    expect(addExistingPlayerQuick).not.toHaveBeenCalled();
  });

  it("asks before a second player named like one who played, with the search failed too", async () => {
    vi.mocked(lookUpPlayers).mockRejectedValue(new Error("offline"));
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Rahul Sharma" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Rahul Sharma" },
    });
    expect(
      screen.getByRole("radio", { name: /Rahul Sharma.*Already in this match/ }),
    ).toBeDisabled();
    const add = screen.getByRole("button", {
      name: /Add .Rahul Sharma. as a new player/,
    });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(
      screen.getByRole("group", { name: "Is this Rahul Sharma?" }),
    ).toBeInTheDocument();
    expect(createPlayerQuick).not.toHaveBeenCalled();
  });

  const replaceWithRavi = async () => {
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Rahul Sharma" }));
    fireEvent.click(screen.getByRole("radio", { name: /Ravi Kumar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    await waitFor(() => expect(replacePlayerInMatch).toHaveBeenCalled());
  };

  it("offers to remove a replaced duplicate with no other match", async () => {
    vi.mocked(replacePlayerInMatch).mockResolvedValue({
      success: true,
      error: null,
      leftover: { otherMatches: 0 },
    });
    vi.mocked(removeReplacedPlayer).mockResolvedValue({
      success: true,
      error: null,
    });
    await replaceWithRavi();
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove from squad" }),
    );
    await waitFor(() =>
      expect(removeReplacedPlayer).toHaveBeenCalledWith("m1", "t1", "rahul"),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Remove from squad" }),
      ).toBeNull(),
    );
  });

  it("brings the offer into view: the row it came from may be far down the page", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.mocked(replacePlayerInMatch).mockResolvedValue({
      success: true,
      error: null,
      leftover: { otherMatches: 0 },
    });
    await replaceWithRavi();
    await screen.findByRole("button", { name: "Remove from squad" });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
  });

  it("points to the squad when a replaced duplicate has other matches", async () => {
    vi.mocked(replacePlayerInMatch).mockResolvedValue({
      success: true,
      error: null,
      leftover: { otherMatches: 3 },
    });
    await replaceWithRavi();
    expect(
      await screen.findByRole("link", { name: "Open the squad" }),
    ).toHaveAttribute("href", "/teams/t1?tab=squad");
    expect(screen.getByRole("status")).toHaveTextContent("3 other matches");
    expect(screen.queryByRole("button", { name: "Remove from squad" })).toBeNull();
  });

  it("says nothing about a replaced player with an account", async () => {
    vi.mocked(replacePlayerInMatch).mockResolvedValue({
      success: true,
      error: null,
      leftover: null,
    });
    await replaceWithRavi();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Keep them" })).toBeNull();
  });

  it("keeps the player when asked", async () => {
    vi.mocked(replacePlayerInMatch).mockResolvedValue({
      success: true,
      error: null,
      leftover: { otherMatches: 0 },
    });
    await replaceWithRavi();
    fireEvent.click(await screen.findByRole("button", { name: "Keep them" }));
    expect(removeReplacedPlayer).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Keep them" })).toBeNull();
  });

  it("says why a replacement was refused, and Cancel closes the choice", async () => {
    vi.mocked(replacePlayerInMatch).mockResolvedValue({
      success: false,
      error: "Add the player to the team's squad first.",
    });
    render(<MatchPlayersEditor match={match} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace Rahul Sharma" }));
    fireEvent.click(screen.getByRole("radio", { name: /Ravi Kumar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Add the player to the team's squad first.",
    );
    // Cancel is disabled while the request is in flight: wait for it.
    const cancel = screen.getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(cancel).toBeEnabled());
    fireEvent.click(cancel);
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});

describe("Players page order", () => {
  it("lists who played A to Z, not in the order they first had a part", () => {
    const played = makeMatch({
      ...(match as object),
      team1: {
        id: "t1",
        name: "Lions",
        team_players: squad("t1", [
          ["zara", "Zara Khan"],
          ["amit", "Amit Rao"],
        ]),
      },
      innings: [
        {
          id: "i1",
          match_id: "m1",
          innings_number: 1,
          team_id: "t1",
          batting_performances: [
            { user_id: "zara", runs_scored: 10, balls_faced: 8, is_out: true },
            { user_id: "amit", runs_scored: 4, balls_faced: 3, is_out: false },
          ],
          bowling_performances: [],
          fall_of_wickets: [],
        },
      ],
    } as never);
    render(<MatchPlayersEditor match={played} />);
    const replace = screen
      .getAllByRole("button", { name: /^Replace / })
      .map((b) => b.getAttribute("aria-label"));
    expect(replace.slice(0, 2)).toEqual(["Replace Amit Rao", "Replace Zara Khan"]);
  });
});

describe("Players page: squad players who did not play", () => {
  // 5 Dec: Dev (here) was added to Lions by mistake and bowled for Tigers;
  // nothing on the match's pages could take him off Lions' squad.
  const both = makeMatch({
    ...(match as object),
    team1: {
      id: "t1",
      name: "Lions",
      team_players: [
        ...squad("t1", [
          ["rahul", "Rahul Sharma"],
          ["ravi", "Ravi Kumar"],
        ]),
        ...squad("t1", [["dev", "Dev Patel"]]),
      ],
    },
  } as never);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(removePlayerFromTeam).mockResolvedValue({ success: true } as never);
  });

  it("lists them under each team, saying who played for the other side", () => {
    render(<MatchPlayersEditor match={both} managedTeamIds={["t1"]} />);
    const lions = screen.getByRole("heading", { name: "Lions" }).closest("section")!;
    expect(within(lions).getByText("In the squad, did not play")).toBeInTheDocument();
    expect(within(lions).getByText("Played for Tigers in this match")).toBeInTheDocument();
    expect(within(lions).getByText("Did not play in this match")).toBeInTheDocument();
    // Rahul batted for Lions: not offered.
    expect(
      within(lions).queryByRole("button", { name: "Remove Rahul Sharma from Lions" }),
    ).toBeNull();
    expect(
      within(lions).getByRole("button", { name: "Remove Dev Patel from Lions" }),
    ).toBeInTheDocument();
  });

  it("offers Remove only for the teams the viewer runs", () => {
    render(<MatchPlayersEditor match={both} managedTeamIds={[]} />);
    expect(screen.getByText("Played for Tigers in this match")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
  });

  it("removes one from that team's squad once confirmed", async () => {
    render(<MatchPlayersEditor match={both} managedTeamIds={["t1"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Dev Patel from Lions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove from team" }));
    await waitFor(() =>
      expect(removePlayerFromTeam).toHaveBeenCalledWith("t1", "dev"),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
