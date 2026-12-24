import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { revokeClubInvite, refresh } = vi.hoisted(() => ({
  revokeClubInvite: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("~/app/clubs/actions", () => ({ revokeClubInvite }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: { user_metadata: { full_name: "Asha Rao" } } }),
}));

import { ClubPendingInvites } from "./club-pending-invites";

const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("a club's invites that nobody has used yet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    render(
      <ClubPendingInvites
        club={{ id: "c1", name: "Test Club" }}
        invites={[{ id: "i1", email: "new@mail.example", created_at: "2026-12-20T10:00:00Z" }]}
      />,
    );
  });

  it("can be sent again", () => {
    expect(screen.getByText(/not signed in yet$/, { selector: "p" })).toHaveTextContent(/^Invited Sun 20 Dec/);
    tap("Send message again");
    expect((screen.getByLabelText("Invite message") as HTMLTextAreaElement).value).toMatch(
      /Asha Rao invited you to join Test Club[^]*\/clubs\/c1\?invite=new@mail\.example/,
    );
  });

  it("are withdrawn after a second tap, and the page read again", async () => {
    revokeClubInvite.mockResolvedValue({ success: true });
    tap("Withdraw");
    expect(revokeClubInvite).not.toHaveBeenCalled();
    tap("Confirm withdraw");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(revokeClubInvite).toHaveBeenCalledWith("c1", "i1");
  });

  it("say why one could not be withdrawn", async () => {
    revokeClubInvite.mockResolvedValue({ error: "This invite was already accepted" });
    tap("Withdraw");
    tap("Confirm withdraw");
    expect(await screen.findByRole("alert")).toHaveTextContent("already accepted");
    revokeClubInvite.mockRejectedValue(new Error("offline"));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm withdraw" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not reach the server"));
    expect(refresh).not.toHaveBeenCalled();
  });
});
