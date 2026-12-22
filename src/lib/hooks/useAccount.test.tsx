import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async (_options?: { everywhere?: boolean }) => {});
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m) } }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ signOut, user: null }) }));
vi.mock("~/lib/firebase/client", () => ({ createClient: vi.fn() }));
const pending = { count: 0 };
vi.mock("~/lib/offline-queue", () => ({
  getTotalPendingCount: () => pending.count,
}));

import { useSignOut } from "./useAccount";

function SignOutButton() {
  const { signOut: run, signOutEverywhere, pending: busy, dialog } = useSignOut();
  return (
    <>
      <button type="button" onClick={() => void run()}>
        Sign out
      </button>
      <button type="button" disabled={busy} onClick={() => void signOutEverywhere()}>
        All devices
      </button>
      {dialog}
    </>
  );
}

describe("useSignOut (N37)", () => {
  beforeEach(() => {
    signOut.mockClear();
  });

  it("signs out at once when nothing is waiting to be sent", async () => {
    pending.count = 0;
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks in the app's dialog, staying signed in by default, when changes are unsent", async () => {
    pending.count = 2;
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const ask = await screen.findByRole("dialog", {
      name: "2 scoring changes have not been sent",
    });
    expect(within(ask).getByRole("button", { name: "Stay signed in" })).toHaveFocus();
    expect(signOut).not.toHaveBeenCalled();

    fireEvent.click(within(ask).getByRole("button", { name: "Sign out anyway" }));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
  });

  it("stays signed in when told to", async () => {
    pending.count = 1;
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const ask = await screen.findByRole("dialog", {
      name: "1 scoring change has not been sent",
    });
    fireEvent.click(within(ask).getByRole("button", { name: "Stay signed in" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(signOut).not.toHaveBeenCalled();
  });

  it("asks before signing out on all devices, and only then does", async () => {
    pending.count = 0;
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "All devices" }));
    let ask = await screen.findByRole("dialog", {
      name: "Sign out on all devices?",
    });
    fireEvent.click(within(ask).getByRole("button", { name: "Stay signed in" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(signOut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "All devices" }));
    ask = await screen.findByRole("dialog", { name: "Sign out on all devices?" });
    fireEvent.click(
      within(ask).getByRole("button", { name: "Sign out everywhere" }),
    );
    await waitFor(() =>
      expect(signOut).toHaveBeenCalledWith({ everywhere: true }),
    );
  });

  it("says so, still signed in, when the other devices could not be reached", async () => {
    pending.count = 0;
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    signOut.mockRejectedValueOnce(new Error("down"));
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "All devices" }));
    const ask = await screen.findByRole("dialog");
    fireEvent.click(
      within(ask).getByRole("button", { name: "Sign out everywhere" }),
    );
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Could not sign out the other devices. Try again",
      ),
    );
    expect(screen.getByRole("button", { name: "All devices" })).toBeEnabled();
  });
});
