import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => search,
}));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  // Of `useAlsoScoring`, the only one here that is not a hook of its own.
  useQuery: ({ queryKey, enabled }: { queryKey: string[]; enabled: boolean }) =>
    enabled ? scorersOf(queryKey[1]!) : { isLoading: false },
}));
const TEAMS: Record<string, unknown>[] = [
  { id: "t1", name: "Lions", short_name: "LIO", created_by: "u1", player_count: 12 },
  { id: "t2", name: "Tigers", short_name: "TIG", created_by: "u1", player_count: 11 },
  { id: "t3", name: "Hawks", short_name: "HAW", created_by: "u1", player_count: 0 },
  { id: "t9", name: "Strangers", created_by: "someone-else" },
];
const wizard = {
  teams: [...TEAMS],
  tournaments: [] as Record<string, unknown>[],
  clubs: [],
  playerTeamIds: [],
  clubAdminIds: [],
  error: null,
};
/** False: what is the user's own is still being read. */
let wizardThere = true;
/** False: it is what a page before has read, and is being read again. */
let wizardAnew = true;
/** How reading it again ended, when that broke off. */
let wizardBroke: Error | null = null;
/** What a tournament or a club chosen adds. */
let scope: object | undefined;
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useMatchWizardDataQuery: () => ({
    data: wizardThere ? wizard : undefined,
    isLoading: !wizardThere,
    isFetchedAfterMount: wizardAnew,
    error: wizardBroke,
    refetch: vi.fn(),
  }),
  useTournamentRegistrationsQuery: () => ({ data: undefined }),
  useMatchWizardScopeQuery: () => ({ data: scope }),
  useMatchBeforeQuery: (id: string) => (id ? before : { data: undefined }),
  useClubRecordsQuery: (clubId: string, ids: string[]) => ({
    data: clubId && ids.length ? ids.some((id) => knownToClub.has(id)) : undefined,
  }),
}));
/** The match a new one goes by (`?again=`), as its query stands. */
let before: { data?: object | null; isLoading?: boolean; error?: Error; refetch?: () => void } = {};
/** Who scored a match, as its query stands. */
const scorersOf = vi.fn<(id: string) => { data?: object; isLoading?: boolean; failureCount?: number }>();
/** Players who have played in the club (`hasClubRecords`). */
let knownToClub = new Set<string>();
vi.mock("~/lib/blocks/use-blocks", () => ({ useBlocked: () => new Set() }));
// The user's own regulars (the tick list has tests of its own).
vi.mock("~/lib/hooks/useMyPlayers", () => ({ useMyPlayers: () => [] }));
vi.mock("../mutations", () => ({ createMatch: vi.fn() }));
vi.mock("../../teams/actions", () => ({
  createTeamQuick: vi.fn(),
  createPlayerQuick: vi.fn(),
  createPlayersQuick: vi.fn(),
  addExistingPlayerQuick: vi.fn(),
  addExistingPlayersQuick: vi.fn(),
}));
vi.mock("../../tournaments/actions", () => ({ createTournamentTeam: vi.fn() }));
vi.mock("~/lib/player-lookup", () => ({ lookUpPlayers: vi.fn() }));
// What it lets through and when has its own tests (`use-aim.test.tsx`).
vi.mock("~/components/auction/use-aim", () => ({
  useAim: () => ({ mayGo: () => "go" }),
}));

import CreateMatchPage from "./page";
import { createMatch } from "../mutations";
import {
  addExistingPlayerQuick,
  createPlayerQuick,
  createPlayersQuick,
  createTeamQuick,
} from "../../teams/actions";
import { createTournamentTeam } from "../../tournaments/actions";
import { lastScored, rememberScorer } from "~/lib/offline-match-cache";
import { lookUpPlayers } from "~/lib/player-lookup";
import { SETUP_STORAGE_KEY } from "./match-setup";

const startButton = () => screen.getByRole("button", { name: "Start match" });

function chooseTeam(label: RegExp, teamName: string) {
  fireEvent.click(screen.getByRole("button", { name: label }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: new RegExp(teamName) }));
}

describe("New match form", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    search = new URLSearchParams();
    wizard.tournaments = [];
    wizard.clubs = [];
    wizard.clubAdminIds = [];
    wizard.teams = [...TEAMS];
    wizardThere = true;
    wizardAnew = true;
    wizardBroke = null;
    scope = undefined;
    before = {};
    scorersOf.mockReset().mockReturnValue({ isLoading: false });
    knownToClub = new Set();
    vi.mocked(lookUpPlayers).mockResolvedValue({ players: [], more: false });
  });

  it("starts on T20 with a reason why it cannot start yet", () => {
    render(<CreateMatchPage />);
    expect(screen.getByRole("radio", { name: "T20" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByLabelText("Overs per side")).toHaveValue(20);
    expect(screen.getByRole("radio", { name: "Start now" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(startButton()).toBeDisabled();
    expect(startButton()).toHaveAccessibleDescription("Choose your team");
  });

  it("fills overs from a preset and switches to Custom when edited", () => {
    render(<CreateMatchPage />);
    fireEvent.click(screen.getByRole("radio", { name: "T10" }));
    expect(screen.getByLabelText("Overs per side")).toHaveValue(10);
    fireEvent.change(screen.getByLabelText("Overs per side"), {
      target: { value: "16" },
    });
    expect(screen.getByRole("radio", { name: "Custom" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.change(screen.getByLabelText("Overs per side"), {
      target: { value: "0" },
    });
    expect(screen.getByLabelText("Overs per side")).toHaveAccessibleDescription(
      "Overs must be between 1 and 50",
    );
  });

  it("creates the match from two existing teams and opens scoring", async () => {
    vi.mocked(createMatch).mockResolvedValue({
      data: { id: "m1" },
      error: null,
    } as never);
    render(<CreateMatchPage />);

    chooseTeam(/your team/i, "Lions");
    expect(startButton()).toHaveAccessibleDescription("Choose the opponent");
    // Only teams the user may pick are offered.
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("Strangers")).toBeNull();
    expect(within(dialog).queryByText("Lions")).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Search teams"), {
      target: { value: "tig" },
    });
    fireEvent.keyDown(within(dialog).getByLabelText("Search teams"), {
      key: "Enter",
    });

    expect(startButton()).toBeEnabled();
    fireEvent.click(startButton());

    await waitFor(() => expect(push).toHaveBeenCalledWith("/matches/m1/score"));
    const args = vi.mocked(createMatch).mock.calls[0]![0];
    expect(args).toMatchObject({
      title: "Lions vs Tigers",
      matchFormat: "T20",
      oversPerInnings: 20,
      wicketsPerInnings: 10,
      ballsPerOver: 6,
      team1Id: "t1",
      team2Id: "t2",
    });
    expect(Number.isNaN(Date.parse(args.scheduledAt!))).toBe(false);

    // The next match remembers the host and lists recent teams first.
    const stored = JSON.parse(window.localStorage.getItem(SETUP_STORAGE_KEY)!);
    expect(stored).toMatchObject({ lastTeam1Id: "t1", recentTeamIds: ["t1", "t2"] });
  });

  it("remembers the last format and host team", () => {
    window.localStorage.setItem(
      SETUP_STORAGE_KEY,
      JSON.stringify({
        matchFormat: "ODI",
        oversPerInnings: 50,
        lastTeam1Id: "t1",
        recentTeamIds: ["t1", "t3"],
      }),
    );
    render(<CreateMatchPage />);
    expect(screen.getByRole("radio", { name: "ODI" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("button", { name: /your team/i })).toHaveTextContent(
      "Lions",
    );
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const recent = within(screen.getByRole("dialog")).getByRole("group", {
      name: "Recent",
    });
    expect(recent).toHaveTextContent("Hawks");
  });

  it("has your team chosen in a first match, where you run one, and keeps it beside an opponent made here", async () => {
    // A copy from before the team was made may be there first.
    wizard.teams = [TEAMS[3]!];
    const { rerender } = render(<CreateMatchPage />);
    const yours = () => screen.getByRole("button", { name: /your team/i });
    expect(yours()).not.toHaveTextContent("Strangers");
    wizard.teams = [TEAMS[0]!, TEAMS[3]!];
    rerender(<CreateMatchPage />);
    expect(yours()).toHaveTextContent("Lions");
    expect(startButton()).toHaveAccessibleDescription("Choose the opponent");
    vi.mocked(createTeamQuick).mockResolvedValue({
      data: { id: "new", name: "Rivals", short_name: "RIV", club_id: null },
      error: null,
    } as never);
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const dialog = screen.getByRole("dialog");
    // (With no other team to pick, the form for a new one is open.)
    fireEvent.change(within(dialog).getByLabelText("Team name"), {
      target: { value: "Rivals" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));
    await waitFor(() => expect(startButton()).toBeEnabled());
    expect(yours()).toHaveTextContent("Lions");
    expect(screen.getByRole("button", { name: /opponent/i })).toHaveTextContent("Rivals");
  });

  it("leaves the first team to who organises the tournament, also when that is known later", () => {
    search = new URLSearchParams({ tournamentId: "cup" });
    wizard.teams = [TEAMS[0]!];
    const { rerender } = render(<CreateMatchPage />);
    wizard.tournaments = [{ id: "cup", name: "Sunday Cup", created_by: "u1" }];
    rerender(<CreateMatchPage />);
    expect(screen.getByRole("button", { name: /first team/i })).not.toHaveTextContent("Lions");
    expect(startButton()).toHaveAccessibleDescription("Choose the first team");
  });

  it("takes no team of the club for their only one before it knows what else they run", () => {
    search = new URLSearchParams({ clubId: "c1" });
    const teams = [
      { ...TEAMS[0]!, club_id: "c1" },
      { ...TEAMS[3]!, club_id: "c1" },
    ];
    // The club's teams come in one reading, their own in two.
    scope = { teams, tournaments: [], clubs: [{ id: "c1", name: "Riverside" }] };
    wizardThere = false;
    const { rerender } = render(<CreateMatchPage />);
    wizard.teams = teams;
    wizard.clubAdminIds = ["c1"] as never;
    wizardThere = true;
    rerender(<CreateMatchPage />);
    expect(screen.getByRole("button", { name: /your team/i })).not.toHaveTextContent("Lions");
    expect(startButton()).toHaveAccessibleDescription("Choose your team");
  });

  it("leaves both sides empty for who has no team and makes the opponent first", async () => {
    wizard.teams = [];
    vi.mocked(createTeamQuick).mockResolvedValue({
      data: { id: "new", name: "Rivals", short_name: "RIV", club_id: null },
      error: null,
    } as never);
    render(<CreateMatchPage />);
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Team name"), {
      target: { value: "Rivals" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /opponent/i })).toHaveTextContent("Rivals"),
    );
    expect(startButton()).toHaveAccessibleDescription("Choose your team");
  });

  it("creates an opponent inline with a short name and selects it", async () => {
    vi.mocked(createTeamQuick).mockResolvedValue({
      data: { id: "new", name: "Rivals", short_name: "RIV", club_id: null },
      error: null,
    } as never);
    render(<CreateMatchPage />);
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Search teams"), {
      target: { value: "Rivals" },
    });
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "No team matches",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: /new team/i }));
    expect(within(dialog).getByLabelText("Team name")).toHaveValue("Rivals");
    expect(within(dialog).getByLabelText("Short name")).toHaveValue("RIV");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /opponent/i })).toHaveTextContent(
        "Rivals",
      ),
    );
    expect(createTeamQuick).toHaveBeenCalledWith("Rivals", "RIV");
    expect(screen.getByText(/No players yet/)).toBeInTheDocument();
  });

  it("shows the server's message when a new team cannot be created", async () => {
    vi.mocked(createTeamQuick).mockResolvedValue({
      data: null,
      error: "Team name already taken",
    } as never);
    render(<CreateMatchPage />);
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /new team/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter a team name");
    expect(createTeamQuick).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("Team name"), {
      target: { value: "Lions" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Team name already taken",
    );
  });

  it("adds players to a team with an empty squad without leaving the form", async () => {
    vi.mocked(createPlayerQuick).mockResolvedValue({
      data: { user_id: "p1", full_name: "Ravi" },
      error: null,
    } as never);
    const { rerender } = render(<CreateMatchPage />);
    chooseTeam(/opponent/i, "Hawks");
    fireEvent.click(screen.getByRole("button", { name: "Add players to Hawks" }));
    const input = screen.getByLabelText("Add a player to Hawks");
    fireEvent.change(input, { target: { value: "Ravi" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(createPlayerQuick).toHaveBeenCalledWith("t3", "Ravi"),
    );
    const added = await screen.findByText(/Added: Ravi/);
    expect(added).toHaveTextContent("1 player in the squad");
    // The teams are read again, as after one is made here: Ravi is in its own list now.
    wizard.teams = TEAMS.map((t) =>
      t.id === "t3" ? { ...t, player_count: 1, player_ids: ["p1"] } : t,
    );
    rerender(<CreateMatchPage />);
    expect(added).toHaveTextContent("1 player in the squad");
  });

  it("schedules for later only once a date is set", async () => {
    vi.mocked(createMatch).mockResolvedValue({
      data: { id: "m2" },
      error: null,
    } as never);
    render(<CreateMatchPage />);
    chooseTeam(/your team/i, "Lions");
    chooseTeam(/opponent/i, "Tigers");
    fireEvent.click(screen.getByRole("radio", { name: "Schedule" }));
    const button = screen.getByRole("button", { name: "Schedule match" });
    expect(button).toHaveAccessibleDescription("Pick a date and time");
    fireEvent.change(screen.getByLabelText("Date and time"), {
      target: { value: "2026-10-20T15:30" },
    });
    fireEvent.click(button);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/matches/m2"));
    expect(vi.mocked(createMatch).mock.calls[0]![0].scheduledAt).toBe(
      new Date("2026-10-20T15:30").toISOString(),
    );
  });

  it("keeps the form and shows the error when creation fails", async () => {
    vi.mocked(createMatch).mockResolvedValue({
      data: null,
      error: "You do not have permission",
    } as never);
    render(<CreateMatchPage />);
    chooseTeam(/your team/i, "Lions");
    chooseTeam(/opponent/i, "Tigers");
    fireEvent.click(startButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You do not have permission",
    );
    expect(push).not.toHaveBeenCalled();
    expect(startButton()).toBeEnabled();
  });

  it("keeps optional details behind More options", () => {
    render(<CreateMatchPage />);
    const toggle = screen.getByRole("button", { name: /more options/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("Venue (optional)")).not.toBeVisible();
    fireEvent.click(toggle);
    expect(screen.getByLabelText("Venue (optional)")).toBeVisible();
    expect(screen.getByLabelText("Balls per over")).toHaveValue(6);
  });

  it("keeps the form when the server cannot be reached, and lets you retry", async () => {
    vi.mocked(createMatch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<CreateMatchPage />);
    chooseTeam(/your team/i, "Lions");
    chooseTeam(/opponent/i, "Tigers");
    fireEvent.click(startButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server. Try again.",
    );
    expect(startButton()).toBeEnabled();
    expect(screen.getByRole("button", { name: /your team/i })).toHaveTextContent(
      "Lions",
    );

    vi.mocked(createMatch).mockResolvedValueOnce({
      data: { id: "m3" },
      error: null,
    } as never);
    fireEvent.click(startButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith("/matches/m3/score"));
  });

  it("says so when a new team or player cannot reach the server", async () => {
    vi.mocked(createTeamQuick).mockRejectedValueOnce(new TypeError("fetch"));
    vi.mocked(createPlayerQuick).mockRejectedValueOnce(new TypeError("fetch"));
    render(<CreateMatchPage />);

    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /new team/i }));
    fireEvent.change(within(dialog).getByLabelText("Team name"), {
      target: { value: "Rivals" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Could not reach the server. Try again.",
    );
    expect(
      within(dialog).getByRole("button", { name: "Create team" }),
    ).toBeEnabled();
    fireEvent.keyDown(dialog, { key: "Escape" });

    chooseTeam(/opponent/i, "Hawks");
    fireEvent.click(screen.getByRole("button", { name: "Add players to Hawks" }));
    const input = screen.getByLabelText("Add a player to Hawks");
    fireEvent.change(input, { target: { value: "Ravi" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server. Try again.",
    );
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
  });

  it("explains that a friendly lists only your own teams", () => {
    render(<CreateMatchPage />);
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Search teams"), {
      target: { value: "Strangers" },
    });
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "No team matches",
    );
    expect(dialog).toHaveTextContent(/A friendly lists only your own teams/);
  });

  it("starts a tournament match with the tournament's overs and wickets", () => {
    wizard.tournaments = [
      {
        id: "tour",
        name: "Sixteen Cup",
        match_format: "Custom",
        overs_per_innings: 16,
        wickets_per_innings: 8,
        created_by: "u1",
      },
    ];
    search = new URLSearchParams("tournamentId=tour");
    render(<CreateMatchPage />);
    expect(screen.getByLabelText("Overs per side")).toHaveValue(16);
    expect(screen.getByRole("radio", { name: "Custom" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: /more options/i }));
    expect(screen.getByLabelText("Wickets per side")).toHaveValue(8);
  });

  it("has the last batter bat on alone where that is ticked, in a match of its own", async () => {
    vi.mocked(createMatch).mockResolvedValue({ data: { id: "m1" }, error: null } as never);
    render(<CreateMatchPage />);
    chooseTeam(/your team/i, "Lions");
    chooseTeam(/opponent/i, "Tigers");
    fireEvent.click(screen.getByRole("button", { name: /more options/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: "The last batter bats on alone" }));
    expect(screen.getByText(/10 wickets, the last batter bats on/)).toBeInTheDocument();
    fireEvent.click(startButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(vi.mocked(createMatch).mock.calls[0]![0]).toMatchObject({ lastManStands: true });
    // The next one begins as this one was.
    expect(JSON.parse(window.localStorage.getItem(SETUP_STORAGE_KEY)!)).toMatchObject({ lastManStands: true });
  });

  it("leaves that to the tournament in one of its matches", () => {
    wizard.tournaments = [
      { id: "tour", name: "Box Cup", match_format: "T10", last_man_stands: true, created_by: "u1" },
    ];
    search = new URLSearchParams("tournamentId=tour");
    render(<CreateMatchPage />);
    expect(screen.getByText(/10 wickets, the last batter bats on/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /more options/i }));
    expect(screen.queryByRole("checkbox", { name: "The last batter bats on alone" })).toBeNull();
  });

  it("lets the organiser make a tournament's team in place, entered at once", async () => {
    wizard.tournaments = [
      { id: "tour", name: "Sixteen Cup", match_format: "T20", created_by: "u1" },
    ];
    search = new URLSearchParams("tournamentId=tour");
    vi.mocked(createTournamentTeam).mockResolvedValue({
      team: { id: "new", name: "Rivals", short_name: "RIV" },
      status: "confirmed",
      error: null,
    });
    render(<CreateMatchPage />);
    fireEvent.click(screen.getByRole("button", { name: /second team/i }));
    const dialog = screen.getByRole("dialog");
    // No team is in the tournament yet: straight to a new one.
    fireEvent.change(within(dialog).getByLabelText("Team name"), {
      target: { value: "Rivals" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create team" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /second team/i }),
      ).toHaveTextContent("Rivals"),
    );
    expect(createTournamentTeam).toHaveBeenCalledWith("tour", "Rivals", "RIV");
    expect(createTeamQuick).not.toHaveBeenCalled();
  });

  it("offers no new team to someone who does not run the tournament", () => {
    wizard.tournaments = [
      { id: "tour", name: "Sixteen Cup", match_format: "T20", created_by: "u9" },
    ];
    search = new URLSearchParams("tournamentId=tour");
    render(<CreateMatchPage />);
    fireEvent.click(screen.getByRole("button", { name: /opponent/i }));
    expect(
      within(screen.getByRole("dialog")).queryByRole("button", { name: /new team/i }),
    ).not.toBeInTheDocument();
  });

  describe("the same match again", () => {
    /** Eight overs between two teams of theirs, by rules of their own. */
    const played = {
      id: "m0",
      match_format: "Custom",
      overs_per_innings: 8,
      wickets_per_innings: 7,
      balls_per_over: 5,
      wide_runs_to_batsman: true,
      last_man_stands: true,
      free_hit: false,
      team1_id: "t2",
      team2_id: "t1",
      team1_snapshot: { id: "t2", name: "Tigers" },
      team2_snapshot: { id: "t1", name: "Lions" },
      venue: "Green Park",
      club_id: null,
    };
    const again = (more: object = {}) => {
      search = new URLSearchParams("again=m0");
      before = { data: { ...played, ...more } };
      vi.mocked(createMatch).mockResolvedValue({ data: { id: "m1" }, error: null } as never);
      return render(<CreateMatchPage />);
    };
    const side = (name: RegExp) => screen.getByRole("button", { name });
    const sent = async () => {
      fireEvent.click(startButton());
      await waitFor(() => expect(createMatch).toHaveBeenCalled());
      return vi.mocked(createMatch).mock.calls[0]![0];
    };

    it("has both teams, the rules and the ground filled in, and makes nothing by itself", async () => {
      // What the device remembers comes second.
      window.localStorage.setItem(
        SETUP_STORAGE_KEY,
        JSON.stringify({ matchFormat: "ODI", oversPerInnings: 50, lastTeam1Id: "t3", recentTeamIds: ["t3"] }),
      );
      again();
      expect(screen.getByText("Filled in from Tigers v Lions.")).toBeInTheDocument();
      expect(side(/your team/i)).toHaveTextContent("Tigers");
      expect(side(/opponent/i)).toHaveTextContent("Lions");
      expect(screen.getByLabelText("Overs per side")).toHaveValue(8);
      expect(screen.getByLabelText("Wickets per side")).toHaveValue(7);
      expect(screen.getByLabelText("Venue (optional)")).toHaveValue("Green Park");
      expect(createMatch).not.toHaveBeenCalled();
      expect(await sent()).toMatchObject({
        team1Id: "t2",
        team2Id: "t1",
        matchFormat: "Custom",
        oversPerInnings: 8,
        wicketsPerInnings: 7,
        ballsPerOver: 5,
        wideRunsToBatsman: true,
        lastManStands: true,
        freeHit: false,
        venue: "Green Park",
      });
    });

    it("lets everything be changed", async () => {
      again();
      chooseTeam(/opponent/i, "Hawks");
      fireEvent.change(screen.getByLabelText("Overs per side"), { target: { value: "6" } });
      expect(await sent()).toMatchObject({ team1Id: "t2", team2Id: "t3", oversPerInnings: 6 });
    });

    it("leaves out a team that is not theirs, and says so until another is chosen", () => {
      again({ team1_id: "t9", team1_snapshot: { id: "t9", name: "Strangers" } });
      // The one that is theirs is "Your team", whichever side it was on.
      expect(side(/your team/i)).toHaveTextContent("Lions");
      expect(startButton()).toHaveAccessibleDescription("Choose the opponent");
      expect(screen.getByText(/Strangers is not one of your teams, so it is left out/)).toBeInTheDocument();
      expect(screen.getByLabelText("Overs per side")).toHaveValue(8);
      chooseTeam(/opponent/i, "Hawks");
      expect(screen.queryByText(/left out/)).toBeNull();
    });

    it("says so only of a list read since, as the opponent may have been made meanwhile", async () => {
      wizard.teams = TEAMS.filter((t) => t.id !== "t1");
      wizardAnew = false;
      const { rerender } = again();
      const waits = () => {
        expect(screen.queryByText(/Filled in/)).toBeNull();
        expect(startButton()).toBeDisabled();
      };
      expect(screen.getByRole("status")).toHaveTextContent("Loading teams");
      waits();
      // Read again, but not to its end.
      wizardAnew = true;
      wizardBroke = new Error("unavailable");
      rerender(<CreateMatchPage />);
      expect(screen.getByRole("alert")).toHaveTextContent("Teams could not be loaded. unavailable");
      waits();
      wizardBroke = null;
      wizard.teams = [...TEAMS];
      rerender(<CreateMatchPage />);
      expect(screen.getByText("Filled in from Tigers v Lions.")).toBeInTheDocument();
      expect(await sent()).toMatchObject({ team1Id: "t2", team2Id: "t1" });
    });

    it("has both at once when the list of before knows them", () => {
      wizardAnew = false;
      again();
      expect(side(/your team/i)).toHaveTextContent("Tigers");
      expect(side(/opponent/i)).toHaveTextContent("Lions");
    });

    it("stays in its club, with whose stats counted", async () => {
      wizard.clubs = [{ id: "c1", name: "Riverside CC" }] as never;
      wizard.clubAdminIds = ["c1"] as never;
      again({ club_id: "c1", club_side: "team1" });
      expect(screen.getByText("For Riverside CC")).toBeInTheDocument();
      expect(await sent()).toMatchObject({ clubId: "c1", clubSide: "team1" });
    });

    it("leaves a club in which this person may not put a match", async () => {
      again({ club_id: "c1" });
      expect(side(/your team/i)).toHaveTextContent("Tigers");
      expect(side(/opponent/i)).toHaveTextContent("Lions");
      expect((await sent()).clubId).toBeUndefined();
    });

    it("waits for the match before anything is filled in", () => {
      search = new URLSearchParams("again=m0");
      before = { isLoading: true };
      const { rerender } = render(<CreateMatchPage />);
      expect(screen.getByRole("status")).toHaveTextContent("Loading");
      expect(screen.queryByRole("button", { name: "Start match" })).toBeNull();
      before = { data: played };
      rerender(<CreateMatchPage />);
      expect(screen.getByLabelText("Overs per side")).toHaveValue(8);
    });

    it("says when it could not be read, and tries again", () => {
      search = new URLSearchParams("again=m0");
      const refetch = vi.fn();
      before = { error: new Error("offline"), refetch };
      render(<CreateMatchPage />);
      expect(screen.getByText("Could not load the last match")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(refetch).toHaveBeenCalled();
    });

    it("is a new match like any other when that one is gone", () => {
      search = new URLSearchParams("again=m0");
      before = { data: null };
      render(<CreateMatchPage />);
      expect(screen.getByLabelText("Overs per side")).toHaveValue(20);
      expect(screen.queryByText(/Filled in/)).toBeNull();
    });
  });

  describe("who else scored the last match", () => {
    const scored = { data: { people: [{ id: "u1", full_name: "Me" }, { id: "per", full_name: "Per Dal" }, { id: "noor", full_name: "Noor Iqbal" }], tournamentId: "" } };
    const row = (name: string) => screen.getByRole("button", { name: `Also scores: ${name}` });
    const start = async () => {
      vi.mocked(createMatch).mockResolvedValue({ data: { id: "m1" }, error: null } as never);
      chooseTeam(/your team/i, "Lions");
      chooseTeam(/opponent/i, "Tigers");
      fireEvent.click(startButton());
      await waitFor(() => expect(createMatch).toHaveBeenCalled());
      return vi.mocked(createMatch).mock.calls[0]![0];
    };

    it("scores this one too, unless a tap takes them off", async () => {
      rememberScorer("m0", "u1");
      scorersOf.mockReturnValue(scored);
      render(<CreateMatchPage />);
      expect(scorersOf).toHaveBeenCalledWith("m0");
      expect(row("Per Dal")).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByText(/Also scores: Me/)).toBeNull();
      fireEvent.click(row("Noor Iqbal"));
      expect(row("Noor Iqbal")).toHaveAttribute("aria-pressed", "false");
      expect(await start()).toMatchObject({ scorerIds: ["per"], scorersOf: "m0" });
      // The one just made is the last one now.
      await waitFor(() => expect(lastScored("u1")).toBe("m1"));
    });

    it("is waited for, so that a quick tap does not leave them out", () => {
      search = new URLSearchParams("again=m5");
      before = { data: { id: "m5", team1_id: "t1", team2_id: "t2" } };
      scorersOf.mockReturnValue({ isLoading: true, failureCount: 0 });
      const { rerender } = render(<CreateMatchPage />);
      expect(startButton()).toBeDisabled();
      expect(startButton()).toHaveAccessibleDescription("Loading the other scorers");
      scorersOf.mockReturnValue(scored);
      rerender(<CreateMatchPage />);
      expect(scorersOf).toHaveBeenLastCalledWith("m5");
      expect(row("Per Dal")).toBeInTheDocument();
      expect(startButton()).toBeEnabled();
    });

    it("says nothing when nobody did", async () => {
      render(<CreateMatchPage />);
      expect(screen.queryByText(/Also scores/)).toBeNull();
      expect(await start()).not.toHaveProperty("scorerIds");
    });
  });

  describe("a club match", () => {
    const clubMatch = () => {
      wizard.clubs = [{ id: "c1", name: "Riverside CC" }] as never;
      wizard.clubAdminIds = ["c1"] as never;
      search = new URLSearchParams("clubId=c1");
      vi.mocked(createMatch).mockResolvedValue({
        data: { id: "m1" },
        error: null,
      } as never);
      render(<CreateMatchPage />);
      chooseTeam(/your team/i, "Lions");
      chooseTeam(/opponent/i, "Tigers");
    };
    const question = () =>
      screen.getByRole("group", { name: "Whose stats count for Riverside CC?" });
    const answer = (name: RegExp) =>
      within(question()).getByRole("radio", { name });

    it("asks whose stats count, the same way as everywhere else, and counts both teams by default", async () => {
      clubMatch();
      expect(answer(/both teams/i)).toBeChecked();
      expect(question()).toHaveTextContent(
        "Everyone's stats count: both teams are club players.",
      );
      fireEvent.click(startButton());
      await waitFor(() => expect(createMatch).toHaveBeenCalled());
      expect(vi.mocked(createMatch).mock.calls[0]![0]).toMatchObject({
        clubId: "c1",
        clubSide: "both",
      });
    });

    it("counts only your team against an outside team", async () => {
      clubMatch();
      fireEvent.click(answer(/only lions/i));
      expect(answer(/only lions/i)).toBeChecked();
      expect(question()).toHaveTextContent(
        "The other team, Tigers, is from outside the club. Its players keep their own stats.",
      );
      fireEvent.click(startButton());
      await waitFor(() => expect(createMatch).toHaveBeenCalled());
      expect(vi.mocked(createMatch).mock.calls[0]![0]).toMatchObject({
        clubSide: "team1",
      });
    });

    it("suggests only your team when none of the opponent's players has played for the club", () => {
      knownToClub = new Set(["l1"]);
      wizard.teams = wizard.teams.map((t) =>
        t.id === "t1"
          ? { ...t, player_ids: ["l1", "l2"] }
          : t.id === "t2"
            ? { ...t, player_ids: ["x1", "x2"] }
            : t,
      );
      clubMatch();
      expect(answer(/only lions/i)).toBeChecked();
      // The suggestion can be undone.
      fireEvent.click(answer(/both teams/i));
      expect(answer(/both teams/i)).toBeChecked();
    });

    it("makes no guess for a club nobody has played for yet", () => {
      wizard.teams = wizard.teams.map((t) =>
        t.id === "t2" ? { ...t, player_ids: ["x1", "x2"] } : t,
      );
      clubMatch();
      expect(answer(/both teams/i)).toBeChecked();
    });
  });

  it("fills a side from a pasted list, and keeps it until each name is decided", async () => {
    const names = [
      ...["Asha Rao", "Bala Iyer", "Chand Mia", "Dev Patel", "Esha Nair", "Farid Ali"],
      ...["Gopal Das", "Hari Om", "Ivo Penn", "Jai Sen", "Kiran Bose", "Lalit Rane"],
    ];
    const like = {
      name: names[11]!,
      reason: `${names[11]} is already on OpenScorer: add them by search, or this name on its own if it is someone else`,
    };
    vi.mocked(createPlayersQuick).mockResolvedValue({
      data: {
        added: names.slice(0, 11).map((name) => ({ user_id: `id-${name}`, full_name: name })),
        held: [like],
      },
      error: null,
    });
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    render(<CreateMatchPage />);
    chooseTeam(/opponent/i, "Hawks");
    press("Add players to Hawks");
    press("Paste a list of names");
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: names.join("\n") },
    });
    press("Check 12 names");
    fireEvent.click(await screen.findByRole("button", { name: "Add 12 players" }));
    // Eleven are in, a whole side. The twelfth is still asked about.
    fireEvent.click(await screen.findByRole("button", { name: "Decide 1 name" }));
    press("Leave them out");
    press("Done");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("11 players")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add players to Hawks" })).toBeNull();
  });

  describe("adding players by name", () => {
    const rahul = {
      id: "u-rahul",
      name: "Rahul Sharma",
      username: null,
      matches: 42,
    };
    const openHawks = () => {
      render(<CreateMatchPage />);
      chooseTeam(/opponent/i, "Hawks");
      fireEvent.click(
        screen.getByRole("button", { name: "Add players to Hawks" }),
      );
      return screen.getByLabelText("Add a player to Hawks");
    };

    it("offers the existing player instead of adding them twice", async () => {
      vi.mocked(lookUpPlayers).mockResolvedValue({
        players: [rahul],
        more: false,
      });
      vi.mocked(addExistingPlayerQuick).mockResolvedValue({
        data: { user_id: "u-rahul", full_name: "Rahul Sharma" },
        error: null,
      } as never);
      const input = openHawks();
      fireEvent.change(input, { target: { value: "rahul" } });
      // Enter before the suggestions show: it looks first, adds nobody.
      fireEvent.keyDown(input, { key: "Enter" });
      const pick = await screen.findByRole("button", {
        name: /Add Rahul Sharma/,
      });
      expect(pick).toHaveTextContent("42 matches");
      expect(createPlayerQuick).not.toHaveBeenCalled();

      fireEvent.click(pick);
      await waitFor(() =>
        expect(addExistingPlayerQuick).toHaveBeenCalledWith("t3", "u-rahul"),
      );
      expect(await screen.findByText(/Added: Rahul Sharma/)).toHaveTextContent(
        "1 player in the squad",
      );
    });

    it("offers people from your teams first, with their team, without guessing", async () => {
      wizard.teams = wizard.teams.map((t) =>
        t.id === "t1"
          ? {
              ...t,
              player_ids: ["u-rahul"],
              players: [{ id: "u-rahul", name: "Rahul Sharma" }],
            }
          : t,
      );
      // Someone else of that name elsewhere on OpenScorer.
      vi.mocked(lookUpPlayers).mockResolvedValue({
        players: [rahul, { ...rahul, id: "u-other", matches: 3 }],
        more: false,
      });
      const input = openHawks();
      fireEvent.change(input, { target: { value: "rah" } });
      const ours = within(
        screen.getByRole("group", { name: "From your teams" }),
      ).getByRole("button", { name: /Add Rahul Sharma/ });
      expect(ours).toHaveTextContent("Plays for Lions");
      fireEvent.keyDown(input, { key: "Enter" });
      expect(createPlayerQuick).not.toHaveBeenCalled();
      // The stranger is listed apart, asking if it is them, and not twice.
      const others = await screen.findByRole("group", {
        name: "Already on OpenScorer",
      });
      expect(others).toHaveTextContent(/Same person\? Pick them/);
      expect(within(others).getAllByRole("button")).toHaveLength(1);
      expect(others).toHaveTextContent("3 matches");
    });

    it("looks up other OpenScorer players only from three letters", async () => {
      const input = openHawks();
      fireEvent.change(input, { target: { value: "ra" } });
      await new Promise((r) => setTimeout(r, 400));
      expect(lookUpPlayers).not.toHaveBeenCalled();
      fireEvent.change(input, { target: { value: "rah" } });
      await waitFor(() =>
        expect(lookUpPlayers).toHaveBeenCalledWith("rah", undefined),
      );
    });

    it("adds nobody on a guess when the search fails, and adding new stays a tap away", async () => {
      vi.mocked(lookUpPlayers).mockRejectedValue(new Error("offline"));
      vi.mocked(createPlayerQuick).mockResolvedValue({
        data: { user_id: "p2", full_name: "Rahul" },
        error: null,
      } as never);
      const input = openHawks();
      fireEvent.change(input, { target: { value: "Rahul" } });
      fireEvent.keyDown(input, { key: "Enter" });
      await screen.findByText(/Could not check whether “Rahul”/);
      expect(createPlayerQuick).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole("button", { name: /^Add “Rahul” as a new player/ }),
      );
      await waitFor(() =>
        expect(createPlayerQuick).toHaveBeenCalledWith("t3", "Rahul"),
      );
    });

    it("does not make a player of a @username nobody has", async () => {
      const input = openHawks();
      fireEvent.change(input, { target: { value: "@rahul_s" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(
        await screen.findByText(/Nobody has the username @rahul_s/),
      ).toBeInTheDocument();
      expect(createPlayerQuick).not.toHaveBeenCalled();
    });

    it("still adds a different person of the same name as a new player", async () => {
      vi.mocked(lookUpPlayers).mockResolvedValue({
        players: [rahul],
        more: false,
      });
      vi.mocked(createPlayerQuick).mockResolvedValue({
        data: { user_id: "p2", full_name: "Rahul" },
        error: null,
      } as never);
      const input = openHawks();
      fireEvent.change(input, { target: { value: "Rahul" } });
      fireEvent.click(
        await screen.findByRole("button", {
          name: /^Add “Rahul” as a new player/,
        }),
      );
      await waitFor(() =>
        expect(createPlayerQuick).toHaveBeenCalledWith("t3", "Rahul"),
      );
    });
  });
});
