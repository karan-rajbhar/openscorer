import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { RegisterTeamDialog } from "./register-team-dialog";
import {
  createTournamentTeam,
  getRegistrableTeams,
  registerTeamForTournament,
} from "~/app/tournaments/actions";

vi.mock("~/app/tournaments/actions", () => ({
  createTournamentTeam: vi.fn(),
  getRegistrableTeams: vi.fn(),
  registerTeamForTournament: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const LIONS = { id: "t1", name: "Lions", short_name: "LIO", players: 11 };
const TIGERS = { id: "t2", name: "Tigers", short_name: null, players: 12 };

const teamList = () => screen.getByRole("list", { name: "Teams you can add" });
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("RegisterTeamDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRegistrableTeams).mockResolvedValue({
      data: [LIONS, TIGERS],
      registered: [],
      error: null,
    });
    vi.mocked(registerTeamForTournament).mockResolvedValue({
      success: true,
      status: "confirmed",
    });
  });

  it("reads an organiser's list on opening, without the teams already in", async () => {
    vi.mocked(getRegistrableTeams).mockResolvedValue({
      data: [LIONS, TIGERS],
      registered: ["t2"],
      error: null,
    });
    render(<RegisterTeamDialog tournamentId="tour-1" isOrganiser />);
    expect(getRegistrableTeams).not.toHaveBeenCalled();

    press("Add teams");
    await waitFor(() => expect(teamList()).toBeInTheDocument());
    expect(getRegistrableTeams).toHaveBeenCalledTimes(1);
    expect(getRegistrableTeams).toHaveBeenCalledWith("tour-1");
    expect(within(teamList()).getByText("Lions (LIO)")).toBeInTheDocument();
    expect(within(teamList()).queryByText("Tigers")).not.toBeInTheDocument();
  });

  it("adds several teams, one tap each, and stays open", async () => {
    render(<RegisterTeamDialog tournamentId="tour-1" isOrganiser />);
    press("Add teams");
    await waitFor(() => expect(teamList()).toBeInTheDocument());

    press("Lions (LIO): add to the tournament");
    await waitFor(() =>
      expect(within(teamList()).getByText("Added")).toBeInTheDocument(),
    );
    press("Tigers: add to the tournament");
    await waitFor(() =>
      expect(within(teamList()).getAllByText("Added")).toHaveLength(2),
    );
    expect(vi.mocked(registerTeamForTournament).mock.calls).toEqual([
      ["tour-1", "t1"],
      ["tour-1", "t2"],
    ]);
    press("Done");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("makes a new team on the spot and enters it", async () => {
    vi.mocked(createTournamentTeam).mockResolvedValue({
      team: { id: "new", name: "Lions B", short_name: "LB" },
      status: "confirmed",
      error: null,
    });
    render(<RegisterTeamDialog tournamentId="tour-1" isOrganiser />);
    press("Add teams");
    await waitFor(() => expect(teamList()).toBeInTheDocument());
    press("New team");
    type("Team name", "Lions B");
    press("Create team");

    await waitFor(() => expect(teamList()).toBeInTheDocument());
    expect(createTournamentTeam).toHaveBeenCalledWith(
      "tour-1",
      "Lions B",
      // "LIO" is the Lions' already.
      "LB",
    );
    expect(registerTeamForTournament).not.toHaveBeenCalled();
    expect(within(teamList()).getByText("Lions B (LB)")).toBeInTheDocument();
    expect(within(teamList()).getByText("Added")).toBeInTheDocument();
  });

  it("starts with a new team for someone who has none", async () => {
    vi.mocked(createTournamentTeam).mockResolvedValue({
      team: { id: "new", name: "Hawks", short_name: "HAW" },
      status: "pending",
      error: null,
    });
    render(<RegisterTeamDialog tournamentId="tour-1" availableTeams={[]} />);
    press("Register team");
    expect(getRegistrableTeams).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Back to list" }),
    ).not.toBeInTheDocument();
    type("Team name", "Hawks");
    press("Create team");

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Request sent for Hawks. The organisers confirm it.",
    );
  });

  it("keeps a team it made but could not enter in the list, to try again", async () => {
    vi.mocked(createTournamentTeam).mockResolvedValue({
      team: { id: "new", name: "Hawks", short_name: "HAW" },
      error: "Too many entries today",
    });
    render(<RegisterTeamDialog tournamentId="tour-1" isOrganiser />);
    press("Add teams");
    await waitFor(() => expect(teamList()).toBeInTheDocument());
    press("New team");
    type("Team name", "Hawks");
    press("Create team");

    await waitFor(() => expect(teamList()).toBeInTheDocument());
    expect(toast.error).toHaveBeenCalledWith("Too many entries today");
    press("Hawks (HAW): add to the tournament");
    await waitFor(() =>
      expect(registerTeamForTournament).toHaveBeenCalledWith("tour-1", "new"),
    );
  });

  it("does not make a second team of a name already in the list", async () => {
    render(<RegisterTeamDialog tournamentId="tour-1" isOrganiser />);
    press("Add teams");
    await waitFor(() => expect(teamList()).toBeInTheDocument());
    press("New team");
    type("Team name", "tigers");
    press("Create team");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /already have a team called tigers/i,
      ),
    );
    expect(createTournamentTeam).not.toHaveBeenCalled();
  });

  it("says what went wrong when the list cannot be read", async () => {
    vi.mocked(getRegistrableTeams).mockRejectedValue(new TypeError("fetch"));
    render(<RegisterTeamDialog tournamentId="tour-1" isOrganiser />);
    press("Add teams");
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
  });

  it("tries again when it is opened again", async () => {
    vi.mocked(getRegistrableTeams).mockRejectedValueOnce(new TypeError("fetch"));
    render(<RegisterTeamDialog tournamentId="tour-1" isOrganiser />);
    press("Add teams");
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    press("Close");
    press("Add teams");
    await waitFor(() => expect(teamList()).toBeInTheDocument());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("teamLabels", () => {
  it("tells two teams of one name apart by their squads, and only them", async () => {
    const { teamLabels } = await import("./register-team-dialog");
    const labels = teamLabels([
      { id: "a", name: "Karan", short_name: "KAR", players: 12 },
      { id: "b", name: "Karan", short_name: "KAR", players: 1 },
      { id: "c", name: "Omkar 11", short_name: "OMK", players: 21 },
    ]);
    expect([...labels.values()]).toEqual([
      "Karan (KAR) · 12 players",
      "Karan (KAR) · 1 player",
      "Omkar 11 (OMK)",
    ]);
  });
});
