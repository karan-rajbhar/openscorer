import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SentInvite } from "~/app/invitations/data";

const revokeInvite = vi.fn<(id: string) => Promise<{ success: boolean }>>(
  async () => ({ success: true }),
);
vi.mock("~/app/invitations/actions", () => ({
  revokeInvite: (id: string) => revokeInvite(id),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("~/components/invite-dialog", () => ({
  InviteDialog: ({ open }: { open?: boolean }) =>
    open ? <div role="dialog" aria-label="Invite someone" /> : null,
}));

import { SentInvitesList } from "./sent-invites-list";

const pending: SentInvite = {
  id: "inv1",
  email: "sam@example.com",
  status: "pending",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: null,
  accepted_by: null,
  scorer_matches: [],
  scorer_tournaments: [],
  stream_match: null,
  auction_team: null,
};

describe("SentInvitesList (N36)", () => {
  beforeEach(() => revokeInvite.mockClear());

  it("asks before revoking, keeping the invite by default", async () => {
    render(<SentInvitesList invites={[pending]} />);
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    const ask = await screen.findByRole("dialog", {
      name: "Revoke the invite to sam@example.com?",
    });
    expect(within(ask).getByRole("button", { name: "Keep invite" })).toHaveFocus();
    expect(revokeInvite).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(revokeInvite).toHaveBeenCalledWith("inv1"));
  });

  it.each<[string, Partial<SentInvite>, string, string]>([
    ["a match to score", { scorer_matches: [{ id: "m1", title: "Lions vs Tigers" }] }, "to help score Lions vs Tigers", "/matches/m1/score?"],
    ["a match's stream", { stream_match: "m1" }, "to run the graphics", "/matches/m1/stream?"],
    ["an auction", { auction_team: { team: "Lions", tournament: { id: "t1", name: "Summer League" } } }, "to bid for Lions in the Summer League auction", "/tournaments/t1/auction?"],
    ["nothing in particular", {}, "to OpenScorer", "/auth/login?"],
  ])("sends an invite to %s again with the page it is to", (_, to, what, page) => {
    render(<SentInvitesList invites={[{ ...pending, ...to }]} inviterName="Asha Rao" />);
    fireEvent.click(screen.getByRole("button", { name: "Send message again" }));
    const message = screen.getByLabelText<HTMLTextAreaElement>("Invite message").value;
    expect(message).toContain(`Asha Rao invited you ${what}`);
    expect(message).toContain(`${page}invite=sam@example.com`);
  });

  it("sends an invite to score a tournament again with its page, and says that it is to that", () => {
    const cup = { id: "t1", name: "Kettle Cup" };
    render(<SentInvitesList invites={[{ ...pending, scorer_tournaments: [cup] }]} inviterName="Asha Rao" />);
    expect(screen.getByText(/^Scorer for/)).toHaveTextContent("Scorer for Kettle Cup");
    expect(screen.getByRole("link", { name: "Kettle Cup" })).toHaveAttribute("href", "/tournaments/t1");
    fireEvent.click(screen.getByRole("button", { name: "Send message again" }));
    const message = screen.getByLabelText<HTMLTextAreaElement>("Invite message").value;
    expect(message).toContain("Asha Rao asks you to score Kettle Cup");
    expect(message).toContain("/tournaments/t1?invite=sam@example.com");
  });

  it("offers an invite from the empty list, under an h2", () => {
    render(<SentInvitesList invites={[]} />);
    expect(
      screen.getByRole("heading", { level: 2, name: "No invites yet" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Invite someone" }));
    expect(screen.getByRole("dialog", { name: "Invite someone" })).toBeInTheDocument();
  });
});
