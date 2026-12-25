import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  getMatchStreamers: vi.fn(),
  addMatchStreamer: vi.fn(),
  removeMatchStreamer: vi.fn(),
  inviteMatchStreamer: vi.fn(),
  searchScorers: vi.fn(),
  getInvitedStreamers: vi.fn(),
  takeStreamerInviteBack: vi.fn(),
}));
vi.mock("~/app/matches/streamers", () => ({
  getMatchStreamers: actions.getMatchStreamers,
  addMatchStreamer: actions.addMatchStreamer,
  removeMatchStreamer: actions.removeMatchStreamer,
  inviteMatchStreamer: actions.inviteMatchStreamer,
}));
vi.mock("~/app/matches/mutations", () => ({
  searchScorers: actions.searchScorers,
}));
vi.mock("~/app/invitations/actions", () => ({
  getInvitedStreamers: actions.getInvitedStreamers,
  takeStreamerInviteBack: actions.takeStreamerInviteBack,
}));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: { user_metadata: { full_name: "Karan R" } } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MatchStreamersSection } from "./match-streamers-section";

describe("MatchStreamersSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    actions.getMatchStreamers.mockResolvedValue({
      data: [{ id: "s1", full_name: "Sam Stream", avatar_url: null }],
      error: null,
    });
    actions.searchScorers.mockResolvedValue({
      data: [{ id: "u2", full_name: "Uma Two", avatar_url: null }],
      error: null,
    });
    actions.getInvitedStreamers.mockResolvedValue({ data: [], error: null });
    actions.addMatchStreamer.mockResolvedValue({ success: true, error: null });
    actions.removeMatchStreamer.mockResolvedValue({ success: true, error: null });
  });

  /** "Remove" by their name, and again in the question that follows. */
  const removeSam = async () => {
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Sam Stream from streamers",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  };

  it("lists the match's streamers and removes one", async () => {
    render(<MatchStreamersSection matchId="m1" />);
    expect(await screen.findByText("Sam Stream")).toBeInTheDocument();
    await removeSam();
    await waitFor(() =>
      expect(actions.removeMatchStreamer).toHaveBeenCalledWith("m1", "s1"),
    );
  });

  it("goes on looking for a name that is typed while somebody is taken off", async () => {
    let taken!: (answer: object) => void;
    actions.removeMatchStreamer.mockReturnValue(
      new Promise((answer) => (taken = answer)),
    );
    render(<MatchStreamersSection matchId="m1" />);
    await removeSam();
    fireEvent.change(screen.getByLabelText("Add streamer by name or email"), {
      target: { value: "Uma" },
    });
    taken({ success: true, error: null });
    expect(
      await screen.findByRole(
        "button",
        { name: "Add Uma Two as a streamer" },
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
  });

  it("adds a registered player picked from the search", async () => {
    render(<MatchStreamersSection matchId="m1" />);
    fireEvent.change(screen.getByLabelText("Add streamer by name or email"), {
      target: { value: "Uma" },
    });
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: "Add Uma Two as a streamer" },
        { timeout: 2000 },
      ),
    );
    await waitFor(() =>
      expect(actions.addMatchStreamer).toHaveBeenCalledWith("m1", "u2"),
    );
  });

  it("invites a new email with a link to the match's stream page", async () => {
    actions.inviteMatchStreamer.mockResolvedValue({
      success: true,
      status: "invited",
      message: "Invite saved. Send them the message below.",
      shareEmail: "new@gmail.com",
    });
    render(<MatchStreamersSection matchId="m1" />);
    fireEvent.change(screen.getByLabelText("Add streamer by name or email"), {
      target: { value: "new@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    const message = (await screen.findByLabelText(
      "Invite message",
    )) as HTMLTextAreaElement;
    expect(actions.inviteMatchStreamer).toHaveBeenCalledWith(
      "new@gmail.com",
      "m1",
    );
    expect(message.value).toContain("Karan R invited you to run the graphics");
    expect(message.value).toContain(
      "/matches/m1/stream?invite=new@gmail.com and",
    );
    // They are among those who are not here yet.
    await waitFor(() =>
      expect(actions.getInvitedStreamers).toHaveBeenCalledTimes(2),
    );
  });

  it("lists who has not signed in yet, to send the message again or withdraw the invite", async () => {
    actions.getInvitedStreamers.mockResolvedValue({
      data: [{ id: "i1", email: "new@gmail.com", created_at: "2026-12-20T10:00:00Z" }],
      error: null,
    });
    actions.takeStreamerInviteBack.mockResolvedValue({ error: null });
    render(<MatchStreamersSection matchId="m1" />);
    expect(await screen.findByText("new@gmail.com")).toBeInTheDocument();
    expect(actions.getInvitedStreamers).toHaveBeenCalledWith("m1");
    fireEvent.click(screen.getByRole("button", { name: "Send message again" }));
    expect((screen.getByLabelText("Invite message") as HTMLTextAreaElement).value).toContain(
      "/matches/m1/stream?invite=new@gmail.com and",
    );
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm withdraw" }));
    await waitFor(() => expect(screen.queryByText("new@gmail.com")).toBeNull());
    expect(actions.takeStreamerInviteBack).toHaveBeenCalledWith("i1", "m1");
  });
});
