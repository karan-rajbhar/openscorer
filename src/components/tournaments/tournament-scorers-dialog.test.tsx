import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

const server = vi.hoisted(() => ({
  getTournamentScorers: vi.fn(),
  getInvitedTournamentScorers: vi.fn(),
  addTournamentScorer: vi.fn(),
  removeTournamentScorer: vi.fn(),
  inviteTournamentScorer: vi.fn(),
  takeTournamentScorerInviteBack: vi.fn(),
  searchScorers: vi.fn(),
}));
vi.mock("~/app/tournaments/scorers", () => server);
vi.mock("~/app/matches/mutations", () => ({ searchScorers: server.searchScorers }));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: { user_metadata: { full_name: "Mira Das" } } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { TournamentScorersDialog } from "./tournament-scorers-dialog";

const person = (id: string, full_name: string) => ({ id, full_name, avatar_url: null, username: id });
const done = { success: true, error: null };

const open = () => {
  render(<TournamentScorersDialog tournament={{ id: "t1", name: "Kettle Cup" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Scorers" }));
  return within(screen.getByRole("dialog", { name: "Scorers" }));
};
const field = () => screen.getByLabelText<HTMLInputElement>("Add scorer by name or email");
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const addNoor = () => screen.findByRole("button", { name: "Add Noor Haq as a scorer" }, { timeout: 2000 });

describe("the scorers of a tournament, on the site", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    server.getTournamentScorers.mockResolvedValue({ data: [person("asha", "Asha More")], error: null });
    server.getInvitedTournamentScorers.mockResolvedValue({ data: [], error: null });
    server.searchScorers.mockResolvedValue({ data: [person("noor", "Noor Haq")], error: null });
    server.addTournamentScorer.mockResolvedValue(done);
    server.removeTournamentScorer.mockResolvedValue(done);
  });

  it("says who they are and what they may do", async () => {
    const dialog = open();
    expect(await dialog.findByText("Asha More")).toBeInTheDocument();
    expect(
      dialog.getByText("They can score every match of this tournament. They cannot change teams, times or the tournament."),
    ).toBeInTheDocument();
    expect(server.getTournamentScorers).toHaveBeenCalledWith("t1");
  });

  it("adds somebody found by name, once", async () => {
    open();
    let answer!: (done: object) => void;
    server.addTournamentScorer.mockReturnValue(new Promise((r) => (answer = r)));
    type("noor");
    fireEvent.click(await addNoor());
    fireEvent.click(await addNoor());
    expect(await addNoor()).toHaveAttribute("aria-busy", "true");
    await act(async () => answer(done));
    expect(server.addTournamentScorer.mock.calls).toEqual([["t1", "noor"]]);
    expect(toast.success).toHaveBeenCalledWith("Noor Haq can now score every match");
    expect(field().value).toBe("");
    await waitFor(() => expect(server.getTournamentScorers).toHaveBeenCalledTimes(2));
  });

  it("adds nobody twice, and says what to do when the name is not known", async () => {
    server.searchScorers.mockResolvedValueOnce({ data: [person("asha", "Asha More")], error: null });
    const dialog = open();
    await dialog.findByText("Asha More");
    type("asha");
    expect(await dialog.findByText("Added", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: /^Add Asha/ })).toBeNull();
    server.searchScorers.mockResolvedValue({ data: [], error: null });
    type("ashak");
    expect(
      await dialog.findByText("Nobody found. Enter their Google email to invite them.", {}, { timeout: 2000 }),
    ).toBeInTheDocument();
  });

  it("has a message for somebody new, which leads to the tournament", async () => {
    server.inviteTournamentScorer.mockResolvedValue({
      success: true,
      status: "invited",
      message: "Invite saved. Send them the message below.",
      shareEmail: "new@mail.example",
    });
    open();
    type("new@mail.example");
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    const { value } = await screen.findByLabelText<HTMLTextAreaElement>("Invite message");
    expect(server.inviteTournamentScorer).toHaveBeenCalledWith("new@mail.example", "t1");
    expect(value).toContain("Mira Das asks you to score Kettle Cup");
    expect(value).toContain("/tournaments/t1?invite=new@mail.example and");
    // They are among those who are not here yet.
    await waitFor(() => expect(server.getInvitedTournamentScorers).toHaveBeenCalledTimes(2));
  });

  it("asks before somebody is taken off", async () => {
    const dialog = open();
    const remove = () => dialog.findByRole("button", { name: "Remove Asha More from scorers" });
    fireEvent.click(await remove());
    const ask = () => within(screen.getByRole("dialog", { name: "Remove Asha More?" }));
    expect(ask().getByText("They can no longer score its matches, except those they made.")).toBeInTheDocument();
    fireEvent.click(ask().getByRole("button", { name: "Keep" }));
    expect(server.removeTournamentScorer).not.toHaveBeenCalled();
    fireEvent.click(await remove());
    fireEvent.click(ask().getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Removed Asha More from scorers"));
    expect(server.removeTournamentScorer.mock.calls).toEqual([["t1", "asha"]]);
  });

  it("keeps what was typed, and says so, when no answer comes", async () => {
    server.addTournamentScorer.mockRejectedValue(new TypeError("Failed to fetch"));
    open();
    type("noor");
    fireEvent.click(await addNoor());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(NETWORK_ERROR_MESSAGE));
    expect(field().value).toBe("noor");
    expect(await addNoor()).toBeEnabled();
  });

  it("does not say that nobody is there when it could not look", async () => {
    server.getTournamentScorers.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    server.searchScorers.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const dialog = open();
    expect(await dialog.findByText("Could not load the scorers")).toBeInTheDocument();
    expect(dialog.queryByText("No scorers yet.")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Try again" }));
    expect(await dialog.findByText("Asha More")).toBeInTheDocument();
    type("noor");
    expect(await dialog.findByText("Could not load players", {}, { timeout: 2000 })).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Try again" }));
    expect(await addNoor()).toBeEnabled();
  });
});
