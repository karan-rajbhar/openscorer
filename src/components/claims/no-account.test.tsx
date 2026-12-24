import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { rememberClaims } from "~/lib/claims/on-device";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { juniors, myClaim, nils } from "./examples";
import { IsThisYou, TheirLink } from "./no-account";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("~/app/players/claims", () => ({
  claimPlayer: vi.fn(),
  makePlayerLink: vi.fn(),
  moveClaim: vi.fn(),
  myClaims: vi.fn(),
  withdrawClaim: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const shareText = vi.hoisted(() => vi.fn());
vi.mock("~/lib/share-match", () => ({ shareText }));

let n = 0;
const show = (children: React.ReactNode) => render(<QueryProvider>{children}</QueryProvider>);

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  auth.user = { id: `user${++n}` };
  window.history.replaceState(null, "", "/players/p1");
});

describe("Is this you?", () => {
  it("signed out: leads through signing in and back to it", () => {
    auth.user = null;
    show(<IsThisYou player={nils} />);
    fireEvent.click(screen.getByRole("button", { name: "That's me" }));
    expect(router.push).toHaveBeenCalledWith(`/auth/login?redirect=${encodeURIComponent("/players/p1?me=1")}`);
  });

  it("back from signing in it asks at once, and not again when the page is loaded again", async () => {
    window.history.replaceState(null, "", "/players/p1?me=1");
    show(<IsThisYou player={nils} askNow />);
    const dialog = await screen.findByRole("dialog", { name: "Is this you?" });
    // Their matches are right behind it.
    expect(within(dialog).queryByRole("link", { name: "See the matches" })).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.search).toBe("");
    expect(screen.getByRole("heading", { name: "Is this you?" })).toBeInTheDocument();
  });

  it("asks nothing of the server until it is tapped", async () => {
    show(<IsThisYou player={nils} />);
    await act(async () => {});
    expect(actions.myClaims).not.toHaveBeenCalled();
  });

  it("shows how it stands in its place once they said so", async () => {
    vi.mocked(actions.claimPlayer).mockResolvedValue({ data: myClaim(), error: null });
    show(<IsThisYou player={nils} />);
    fireEvent.click(screen.getByRole("button", { name: "That's me" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "That's me" }));
    await within(dialog).findByText(/^Waiting for Ravi or Asha/);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(await screen.findByRole("heading", { name: "You said you are nils" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Is this you?" })).toBeNull();
  });

  it("and on a later visit too, but not on another player's page", async () => {
    rememberClaims(auth.user!.id, [{ id: "c1", askedAt: myClaim().askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue({ data: [myClaim()], error: null });
    const { unmount } = show(<IsThisYou player={nils} />);
    expect(await screen.findByRole("heading", { name: "You said you are nils" })).toBeInTheDocument();
    unmount();
    show(<IsThisYou player={{ ...nils, id: "p2", name: "Asha" }} />);
    expect(await screen.findByRole("heading", { name: "Is this you?" })).toBeInTheDocument();
  });

  it.each([
    ["their page is looked at again while they wait for a yes", nils, 5],
    ["another player's is not: what is open is not about them", { ...nils, id: "p2", name: "Asha" }, 1],
  ])("%s", async (_, player, times) => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: Date.parse(myClaim().askedAt) });
    try {
      rememberClaims(auth.user!.id, [{ id: "c1", askedAt: myClaim().askedAt }]);
      vi.mocked(actions.myClaims).mockResolvedValue({ data: [myClaim()], error: null });
      show(<IsThisYou player={player} />);
      await waitFor(() => expect(actions.myClaims).toHaveBeenCalledTimes(1));
      await act(() => vi.advanceTimersByTimeAsync(65_000));
      // And back from another app.
      act(() => focusManager.setFocused(false));
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      act(() => focusManager.setFocused(true));
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(actions.myClaims).toHaveBeenCalledTimes(times);
    } finally {
      vi.useRealTimers();
      focusManager.setFocused(undefined);
    }
  });
});

describe("for whoever runs their team", () => {
  const LINK = {
    url: "https://site.example/join/abc",
    text: "nils: https://site.example/join/abc",
    until: "2027-01-22T10:00:00.000Z",
  };

  it("makes the link only when it is asked for", async () => {
    vi.mocked(actions.makePlayerLink).mockResolvedValue({ data: LINK, error: null });
    show(<TheirLink player={nils} team={juniors} />);
    expect(screen.getByRole("heading", { name: "nils is not on OpenScorer yet" })).toBeInTheDocument();
    expect(actions.makePlayerLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send their link" }));
    const dialog = await screen.findByRole("dialog", { name: "Send this to nils" });
    expect(dialog).toHaveTextContent("Whoever opens it and signs in is nils.");
    expect(await within(dialog).findByLabelText("Message")).toHaveValue("nils: https://site.example/join/abc");
    expect(dialog).toHaveTextContent("Works once, until 22 Jan 2027. A link sent before no longer works.");
    expect(within(dialog).getByRole("link", { name: "Share on WhatsApp" })).toBeInTheDocument();
    expect(actions.makePlayerLink).toHaveBeenCalledWith("t1", "p1");
  });

  it("says there which team goes along with the player", async () => {
    vi.mocked(actions.makePlayerLink).mockResolvedValue({
      data: { ...LINK, note: "Whoever opens it will run Lakeside Juniors too." },
      error: null,
    });
    show(<TheirLink player={nils} team={juniors} />);
    fireEvent.click(screen.getByRole("button", { name: "Send their link" }));
    expect(await screen.findByText("Whoever opens it will run Lakeside Juniors too.")).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toHaveValue(LINK.text);
  });

  it("is the same link for ten minutes, then a new one, and the old one is never shown while that is made", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const made = (text: string) => ({ data: { ...LINK, text }, error: null });
    const open = () => fireEvent.click(screen.getByRole("button", { name: "Send their link" }));
    const close = async () => {
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    };
    try {
      vi.mocked(actions.makePlayerLink).mockResolvedValue(made("the first"));
      show(<TheirLink player={nils} team={juniors} />);
      open();
      expect(await screen.findByLabelText("Message")).toHaveValue("the first");
      await close();
      await vi.advanceTimersByTimeAsync(9 * 60_000);
      open();
      expect(await screen.findByLabelText("Message")).toHaveValue("the first");
      expect(actions.makePlayerLink).toHaveBeenCalledTimes(1);
      await close();

      await vi.advanceTimersByTimeAsync(2 * 60_000);
      let done: (link: ReturnType<typeof made>) => void = () => {};
      vi.mocked(actions.makePlayerLink).mockReturnValue(new Promise((resolve) => (done = resolve)));
      open();
      expect(await screen.findByText("Making the link")).toBeInTheDocument();
      expect(screen.queryByLabelText("Message")).toBeNull();
      await act(async () => done(made("the second")));
      expect(await screen.findByLabelText("Message")).toHaveValue("the second");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not show the old one where no new one could be made", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(actions.makePlayerLink).mockResolvedValue({ data: LINK, error: null });
      show(<TheirLink player={nils} team={juniors} />);
      fireEvent.click(screen.getByRole("button", { name: "Send their link" }));
      await screen.findByLabelText("Message");
      // Shown all the while, so it is not forgotten; then opened again.
      await vi.advanceTimersByTimeAsync(11 * 60_000);
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      vi.mocked(actions.makePlayerLink).mockResolvedValue({ data: null, error: "They have an account by now." });
      fireEvent.click(screen.getByRole("button", { name: "Send their link" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("They have an account by now.");
      expect(screen.queryByLabelText("Message")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says why there is none, with the link that always goes", async () => {
    const inOtherTeams = "They are in other teams too. Only someone who runs all of those can send their link.";
    vi.mocked(actions.makePlayerLink).mockResolvedValue({ data: null, error: inOtherTeams });
    show(<TheirLink player={nils} team={juniors} />);
    fireEvent.click(screen.getByRole("button", { name: "Send their link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(inOtherTeams);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send the link to your group" }));
    expect(shareText).toHaveBeenCalledWith(expect.stringContaining("/teams/t1?tab=squad&me=1"));
  });
});
