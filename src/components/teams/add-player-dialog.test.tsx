import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { ofTeam, pastedText } from "~/lib/auction/pasted-text";
import type { MyPlayer } from "~/lib/my-players";
import { AddPlayerDialog } from "./add-player-dialog";

const lookUpPlayers = vi.fn();
const addPlayerToTeam = vi.fn();
const createPlayerQuick = vi.fn();
const createPlayersQuick = vi.fn();
const addExistingPlayersQuick = vi.fn();
vi.mock("~/app/teams/actions", () => ({
  createPlayersQuick: (...args: unknown[]) => createPlayersQuick(...args),
  addPlayerToTeam: (teamId: string, userId: string) =>
    addPlayerToTeam(teamId, userId),
  createPlayerQuick: (teamId: string, name: string) =>
    createPlayerQuick(teamId, name),
  addExistingPlayersQuick: (teamId: string, ids: string[]) =>
    addExistingPlayersQuick(teamId, ids),
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
/** The signed-in user's own regulars (`useMyPlayers`). */
let regulars: MyPlayer[] = [];
vi.mock("~/lib/hooks/useMyPlayers", () => ({ useMyPlayers: () => regulars }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// What it lets through and when has its own tests (`use-aim.test.tsx`).
vi.mock("~/components/auction/use-aim", () => ({
  useAim: () => ({ mayGo: () => "go" }),
}));
vi.mock("~/lib/player-lookup", () => ({
  lookUpPlayers: (...args: unknown[]) => lookUpPlayers(...args),
}));

async function openAndSearch(query: string) {
  const user = userEvent.setup();
  render(<AddPlayerDialog teamId="t1" />);
  await user.click(screen.getByRole("button", { name: /add player/i }));
  await user.type(screen.getByLabelText(/search players/i), query);
  return user;
}

describe("AddPlayerDialog", () => {
  beforeEach(() => {
    lookUpPlayers.mockReset();
    addPlayerToTeam.mockReset();
    createPlayerQuick.mockReset();
    createPlayersQuick.mockReset();
    addExistingPlayersQuick.mockReset();
    regulars = [];
    localStorage.clear();
  });

  it("stays open from one player to the next, and closes on Done", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "u9", name: "Rahul Sharma", username: "rahul" }],
      more: false,
    });
    addPlayerToTeam.mockResolvedValue({ success: true });
    const user = await openAndSearch("Rahul");
    await user.click(await screen.findByRole("button", { name: /rahul sharma/i }));

    // Still there, the name box empty and ready, the squad filling.
    const box = await screen.findByLabelText(/search players/i);
    await waitFor(() => expect(box).toHaveValue(""));
    expect(screen.getByText("Added: Rahul Sharma.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(screen.queryByLabelText(/search players/i)).toBeNull(),
    );
  });

  it("adds the user's own players ticked off a list in one request", async () => {
    const mine = (id: string, name: string): MyPlayer => ({
      id,
      name,
      username: null,
      teams: 5,
      latest: ["Sunday A"],
    });
    regulars = [mine("r", "Rahul Patil"), mine("s", "Sagar More"), mine("x", "In Squad")];
    addExistingPlayersQuick.mockResolvedValue({
      data: {
        added: [
          { user_id: "r", full_name: "Rahul Patil" },
          { user_id: "s", full_name: "Sagar More" },
        ],
        refused: [],
      },
      error: null,
    });
    const user = userEvent.setup();
    render(<AddPlayerDialog teamId="t1" teamName="Lions" squad={[{ id: "x", name: "In Squad" }]} />);
    await user.click(screen.getByRole("button", { name: /add player/i }));
    expect(screen.queryByRole("button", { name: /In Squad/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Rahul Patil/ }));
    await user.click(screen.getByRole("button", { name: /Sagar More/ }));
    await user.click(screen.getByRole("button", { name: "Add 2 players to Lions" }));

    await waitFor(() =>
      expect(screen.getByText("Added: Rahul Patil, Sagar More.")).toBeInTheDocument(),
    );
    expect(addExistingPlayersQuick).toHaveBeenCalledTimes(1);
    expect(addExistingPlayersQuick).toHaveBeenCalledWith("t1", ["r", "s"]);
    expect(addPlayerToTeam).not.toHaveBeenCalled();
    // Added, they leave the list.
    expect(screen.queryByRole("button", { name: /Rahul Patil/ })).toBeNull();
  });

  it("names who could not be added, and why, for as long as it is open", async () => {
    const mine = (id: string, name: string): MyPlayer => ({
      id,
      name,
      username: null,
      teams: 5,
      latest: ["Sunday A"],
    });
    regulars = [mine("r", "Rahul Patil"), mine("s", "Sagar More"), mine("t", "Tara Bose")];
    const reason = "Only an admin of one of their teams can add them";
    addExistingPlayersQuick.mockResolvedValue({
      data: {
        added: [{ user_id: "r", full_name: "Rahul Patil" }],
        refused: [
          { user_id: "s", reason },
          { user_id: "t", reason },
        ],
      },
      error: null,
    });
    vi.mocked(toast.error).mockClear();
    const press = (name: string | RegExp) =>
      fireEvent.click(screen.getByRole("button", { name }));
    render(<AddPlayerDialog teamId="t1" teamName="Lions" />);
    press("Add player");
    for (const { name } of regulars) press(new RegExp(name));
    press("Add 3 players to Lions");
    await screen.findByText("Added: Rahul Patil.");
    const said = `Not added: Sagar More, Tara Bose. ${reason}`;
    expect(screen.getByRole("alert")).toHaveTextContent(said);
    // Not by a toast: that is gone before anybody misses one of many.
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Search players"), { target: { value: "Dev" } });
    expect(screen.getByRole("alert")).toHaveTextContent(said);
    press("Done");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    press("Add player");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names them in a toast when it was closed by then", async () => {
    regulars = [{ id: "s", name: "Sagar More", username: null, teams: 5, latest: ["Sunday A"] }];
    let answer!: (done: object) => void;
    addExistingPlayersQuick.mockReturnValue(new Promise((r) => (answer = r)));
    vi.mocked(toast.error).mockClear();
    render(<AddPlayerDialog teamId="t1" teamName="Lions" />);
    fireEvent.click(screen.getByRole("button", { name: "Add player" }));
    fireEvent.click(screen.getByRole("button", { name: /Sagar More/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add 1 player to Lions" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    answer({ data: { added: [], refused: [{ user_id: "s", reason: "They cannot be added" }] }, error: null });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Not added: Sagar More. They cannot be added"),
    );
  });

  it("adds exactly one player when a registered player is picked", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "u9", name: "Rahul Sharma", username: "rahul" }],
      more: false,
    });
    addPlayerToTeam.mockResolvedValue({ success: true });
    const user = await openAndSearch("Rahul");

    await user.click(await screen.findByRole("button", { name: /rahul sharma/i }));

    expect(addPlayerToTeam).toHaveBeenCalledTimes(1);
    expect(addPlayerToTeam).toHaveBeenCalledWith("t1", "u9");
    expect(createPlayerQuick).not.toHaveBeenCalled();
  });

  it("lists results outside the add-new button", async () => {
    lookUpPlayers.mockResolvedValue({
      players: [{ id: "u9", name: "Rahul Sharma" }],
      more: false,
    });
    await openAndSearch("Rahul");

    const result = await screen.findByRole("button", { name: /rahul sharma/i });
    const addNew = screen.getByRole("button", {
      name: /add “rahul” as a new player/i,
    });
    expect(addNew.contains(result)).toBe(false);
    expect(result.parentElement?.closest("button")).toBeNull();
  });

  it("creates a new player from the typed name", async () => {
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
    createPlayerQuick.mockResolvedValue({
      data: { user_id: "p1", full_name: "New Guy" },
      error: null,
    });
    const user = await openAndSearch("New Guy");

    const addNew = screen.getByRole("button", {
      name: /add “new guy” as a new player/i,
    });
    // Only once the search has said nobody has that name.
    expect(addNew).toBeDisabled();
    await waitFor(() => expect(addNew).toBeEnabled());
    await user.click(addNew);

    expect(createPlayerQuick).toHaveBeenCalledTimes(1);
    expect(createPlayerQuick).toHaveBeenCalledWith("t1", "New Guy");
    expect(addPlayerToTeam).not.toHaveBeenCalled();
  });

  it("finds and adds a pasted name without the phone number in it", async () => {
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
    createPlayerQuick.mockResolvedValue({
      data: { user_id: "p1", full_name: "Asha Rao" },
      error: null,
    });
    const user = await openAndSearch("Asha Rao 98765 43210");
    const addNew = screen.getByRole("button", {
      name: /add “asha rao” as a new player/i,
    });
    await waitFor(() => expect(addNew).toBeEnabled());
    await user.click(addNew);
    expect(lookUpPlayers).toHaveBeenLastCalledWith("Asha Rao", undefined);
    expect(createPlayerQuick).toHaveBeenCalledWith("t1", "Asha Rao");
  });

  it("lists the team's club members first", async () => {
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
    const user = userEvent.setup();
    render(<AddPlayerDialog teamId="t1" clubId="c1" />);
    await user.click(screen.getByRole("button", { name: /add player/i }));
    await user.type(screen.getByLabelText(/search players/i), "Rahul");
    await waitFor(() =>
      expect(lookUpPlayers).toHaveBeenCalledWith("Rahul", { clubId: "c1" }),
    );
  });

  it("says a failed search failed instead of that nobody matches", async () => {
    lookUpPlayers.mockRejectedValue(new Error("offline"));
    await openAndSearch("Rahul");
    await screen.findByText(
      /Could not check whether “Rahul” is already on OpenScorer/,
    );
    expect(screen.queryByText(/Nobody on OpenScorer/)).toBeNull();
  });

  it("offers no new player for a @username", async () => {
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
    await openAndSearch("@rahul");
    await screen.findByText("Nobody has the username @rahul.");
    expect(screen.queryByRole("button", { name: /as a new player/i })).toBeNull();
  });

  it("fills the squad from a pasted list, once it is said who each of them is", async () => {
    lookUpPlayers.mockImplementation(async (name: string) => ({
      players: name === "Dev Patel" ? [{ id: "dev", name }] : [],
      more: false,
    }));
    addExistingPlayersQuick.mockResolvedValue({
      data: { added: [{ user_id: "dev", full_name: "Dev Patel" }], refused: [] },
      error: null,
    });
    createPlayersQuick.mockResolvedValue({
      data: { added: [{ user_id: "bala", full_name: "Bala Iyer" }], held: [] },
      error: null,
    });
    const press = (name: string | RegExp) =>
      fireEvent.click(screen.getByRole("button", { name }));
    render(
      <AddPlayerDialog
        teamId="t1"
        teamName="Lions"
        squad={[{ id: "asha", name: "Asha Rao" }]}
      />,
    );
    press("Add player");
    press("Paste a list of names");
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: "1. Asha Rao\n2. Bala Iyer\n3. Dev Patel" },
    });
    press("Check 3 names");
    await screen.findByRole("heading", { name: "Who comes in?" });
    expect(screen.getByText("Already in the team: Asha Rao")).toBeInTheDocument();
    press("Decide 1 name");
    press(/^Dev Patel/);
    expect(addExistingPlayersQuick).not.toHaveBeenCalled();
    press("Add 2 players");
    // Back at the search, for whoever is missing.
    await screen.findByText("Added: Dev Patel, Bala Iyer.");
    expect(screen.getByLabelText("Search players")).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("2 players added to the team");
    expect(addExistingPlayersQuick).toHaveBeenCalledWith("t1", ["dev"]);
    expect(createPlayersQuick).toHaveBeenCalledWith(
      "t1",
      ["Bala Iyer"],
      expect.any(String),
    );
  });

  it("knows the people the user plays with in a pasted list, with nobody looked up before one is asked about", async () => {
    regulars = [
      {
        id: "bo",
        name: "Bo Quist",
        username: null,
        teams: 2,
        latest: ["Elm Row W5", "Fir Lane W4"],
      },
    ];
    lookUpPlayers.mockRejectedValueOnce(new Error("no line"));
    let answer: (value: unknown) => void = () => undefined;
    lookUpPlayers.mockReturnValueOnce(new Promise((ok) => (answer = ok)));
    addExistingPlayersQuick.mockResolvedValue({
      data: { added: [{ user_id: "bo3", full_name: "Bo Quist" }], refused: [] },
      error: null,
    });
    const press = (name: string | RegExp) =>
      fireEvent.click(screen.getByRole("button", { name }));
    render(<AddPlayerDialog teamId="t1" teamName="Lions" />);
    press("Add player");
    press("Paste a list of names");
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: "Bo Quist" },
    });
    press("Check 1 name");
    await screen.findByRole("button", { name: "Add 1 player" });
    expect(lookUpPlayers).not.toHaveBeenCalled();

    // Somebody else of that name can be meant: they are looked up now.
    const line = "Bo Quist Plays for Elm Row W5, Fir Lane W4";
    press(`${line} Change`);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Could not reach the server. Try again.",
      ),
    );
    press("Back to the list");
    press(`${line} Change`);
    // Nobody new is made of a name before it is known who has it.
    expect(
      screen.getByRole("button", { name: /^Somebody else/ }),
    ).toBeDisabled();
    answer({
      players: [
        { id: "bo2", name: "Bo Quist", username: "bo_2", matches: 1 },
        { id: "bo", name: "Bo Quist" },
        { id: "bo3", name: "Bo Quist", username: "bo_3", matches: 4 },
      ],
      more: false,
    });
    await screen.findByRole("button", { name: /@bo_3/ });
    const rows = within(
      screen.getByRole("group", { name: "Who is Bo Quist" }),
    ).getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Plays for Elm Row W5, Fir Lane W4"),
      expect.stringContaining("@bo_2 · 1 match"),
      expect.stringContaining("@bo_3 · 4 matches"),
      "Somebody elseAdded as a new player",
      "Leave them out",
    ]);
    press(/@bo_3/);
    press("Add 1 player");
    await screen.findByText("Added: Bo Quist.");
    expect(addExistingPlayersQuick).toHaveBeenCalledWith("t1", ["bo3"]);
  });

  it("keeps a pasted list that did not go in, and sends it again as the same", async () => {
    lookUpPlayers.mockResolvedValue({ players: [], more: false });
    createPlayersQuick.mockRejectedValueOnce(new Error("no answer"));
    createPlayersQuick.mockResolvedValue({
      data: { added: [{ user_id: "bala", full_name: "Bala Iyer" }], held: [] },
      error: null,
    });
    const press = (name: string | RegExp) =>
      fireEvent.click(screen.getByRole("button", { name }));
    render(<AddPlayerDialog teamId="t1" teamName="Lions" />);
    press("Add player");
    press("Paste a list of names");
    fireEvent.change(screen.getByLabelText("One name on each line"), {
      target: { value: "Bala Iyer" },
    });
    press("Check 1 name");
    fireEvent.click(await screen.findByRole("button", { name: "Add 1 player" }));
    await waitFor(() => expect(createPlayersQuick).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add 1 player" })).toBeEnabled(),
    );
    // Closed by mistake, it waits there.
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    press("Add player");
    press("1 pasted name is waiting");
    press("Add 1 player");
    await screen.findByText("Added: Bala Iyer.");
    const [first, second] = createPlayersQuick.mock.calls;
    expect(second).toEqual(first);
    expect(pastedText(ofTeam("t1"))).toBe("");
  });

  it("has the name box ready where typing is all one can do, and leaves a phone's keyboard away from people to tick", async () => {
    const mine: MyPlayer = { id: "r", name: "Rahul Patil", username: null, teams: 5, latest: ["Sunday A"] };
    const open = () => {
      render(<AddPlayerDialog teamId="t1" teamName="Lions" />);
      fireEvent.click(screen.getByRole("button", { name: "Add player" }));
      return screen.getByLabelText("Search players");
    };
    expect(open()).toHaveFocus();
    cleanup();
    regulars = [mine];
    const box = open();
    expect(screen.getByRole("dialog")).toHaveFocus();
    addExistingPlayersQuick.mockResolvedValue({
      data: { added: [{ user_id: "r", full_name: "Rahul Patil" }], refused: [] },
      error: null,
    });
    fireEvent.click(screen.getByRole("button", { name: /Rahul Patil/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add 1 player to Lions" }));
    await screen.findByText("Added: Rahul Patil.");
    expect(box).not.toHaveFocus();
  });
});
