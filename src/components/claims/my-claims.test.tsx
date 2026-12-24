import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { rememberClaims, rememberedClaims } from "~/lib/claims/on-device";
import type { Answer, MyClaim } from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { juniors, myClaim, nils, owls } from "./examples";
import { MyClaims } from "./my-claims";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("~/app/players/claims", () => ({
  moveClaim: vi.fn(),
  myClaims: vi.fn(),
  withdrawClaim: vi.fn(),
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const shareText = vi.hoisted(() => vi.fn());
vi.mock("~/lib/share-match", () => ({ shareText }));

const ok = <T,>(data: T): Answer<T> => ({ data, error: null });
const button = (name: string) => screen.getByRole("button", { name });

let n = 0;
let uid = "";
const page = (onOwnPage = false) =>
  render(
    <QueryProvider>
      <MyClaims uid={uid} onOwnPage={onOwnPage} />
    </QueryProvider>,
  );

/** A page opened later, when this device remembers one that stands like that. */
function later(claim: MyClaim) {
  rememberClaims(uid, [{ id: claim.id, askedAt: claim.askedAt }]);
  vi.mocked(actions.myClaims).mockResolvedValue(ok([claim]));
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  uid = `user${++n}`;
});

describe("what this account said they are", () => {
  it("shows nothing, and asks nothing, where nothing is remembered", async () => {
    const { container } = page();
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
    expect(actions.myClaims).not.toHaveBeenCalled();
  });

  it("says who has to say yes, for each team that has not", async () => {
    later(
      myClaim({
        waitingFor: [
          { team: juniors, people: ["Ravi", "Asha", "Meena"] },
          { team: owls, people: [] },
        ],
      }),
    );
    page();
    expect(await screen.findByRole("heading", { name: "You said you are nils" })).toBeInTheDocument();
    expect(
      screen.getByText("Waiting for Ravi or Asha for Lakeside Juniors and someone who runs Mill Owls to say yes."),
    ).toBeInTheDocument();
  });

  it("reminds them with a message that leads to the squad", async () => {
    later(myClaim());
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Remind them" }));
    expect(shareText).toHaveBeenCalledWith(
      `I am nils in Lakeside Juniors on OpenScorer. Please say yes, so that my matches count for me.\n${window.location.origin}/teams/t1?tab=squad&yes=1`,
    );
  });

  it("is taken back, and gone", async () => {
    later(myClaim());
    vi.mocked(actions.withdrawClaim).mockResolvedValue(ok(null));
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Take it back" }));
    await waitFor(() => expect(screen.queryByText("You said you are nils")).toBeNull());
    expect(actions.withdrawClaim).toHaveBeenCalledWith("c1");
    expect(rememberedClaims(uid)).toEqual([]);
  });

  it("stays when it could not be taken back, and says why", async () => {
    later(myClaim());
    vi.mocked(actions.withdrawClaim).mockRejectedValue(new Error("Failed to fetch"));
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Take it back" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(button("Take it back")).toBeEnabled();
  });

  it.each([
    ["all of it is theirs", myClaim({ state: "done", moved: 12, waitingFor: [] }), "12 matches, 154 runs and 6 wickets are yours now."],
    ["it is on the way", myClaim({ state: "moving", moved: 5, waitingFor: [] }), "5 of 12 matches are yours so far."],
  ])("says so when they said yes meanwhile, and how it stands: %s", async (_, claim, stands) => {
    const tooLate = "They said yes already, so it can no longer be taken back.";
    later(myClaim());
    vi.mocked(actions.withdrawClaim).mockImplementation(async () => {
      vi.mocked(actions.myClaims).mockResolvedValue(ok([claim]));
      return { data: null, error: tooLate };
    });
    vi.mocked(actions.moveClaim).mockReturnValue(new Promise(() => {}));
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Take it back" }));
    expect(await screen.findByText(stands)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(tooLate);
    expect(screen.queryByRole("button", { name: "Take it back" })).toBeNull();
    // Nothing has stopped, so there is nothing to try again.
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("waits while a team of theirs plays, and can still be taken back", async () => {
    const waits = myClaim({ state: "waits", waitingFor: [] });
    later(waits);
    vi.mocked(actions.moveClaim).mockResolvedValue(ok(waits));
    page();
    expect(
      await screen.findByText("Lakeside Juniors is playing now. It all becomes yours once that match is over."),
    ).toBeInTheDocument();
    expect(button("Take it back")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remind them" })).toBeNull();
  });

  it("goes on by itself with matches that were half way, and says where it stopped", async () => {
    later(myClaim({ state: "moving", moved: 5, waitingFor: [] }));
    vi.mocked(actions.moveClaim).mockRejectedValueOnce(new Error("Failed to fetch"));
    page();
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(screen.getByText("5 of 12 matches are yours so far.")).toBeInTheDocument();
    // They have moved in part, so there is no way back.
    expect(screen.queryByRole("button", { name: "Take it back" })).toBeNull();

    vi.mocked(actions.moveClaim).mockResolvedValue(ok(myClaim({ state: "done", moved: 12, waitingFor: [] })));
    fireEvent.click(button("Try again"));
    expect(await screen.findByText("12 matches, 154 runs and 6 wickets are yours now.")).toBeInTheDocument();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("says once that it is done, with the way to their page", async () => {
    later(myClaim({ state: "done", moved: 12, waitingFor: [] }));
    const { unmount } = page();
    expect(await screen.findByText("12 matches, 154 runs and 6 wickets are yours now.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See your page" })).toHaveAttribute("href", `/players/${uid}`);
    unmount();

    await new Promise((later) => setTimeout(later, 2));
    page();
    await act(async () => {});
    expect(screen.queryByText("You said you are nils")).toBeNull();
    expect(actions.myClaims).toHaveBeenCalledTimes(1);
  });

  it("says once that it is somebody else, and on their own page needs no way there", async () => {
    later(myClaim({ state: "refused", waitingFor: [] }));
    page(true);
    expect(await screen.findByText("They say nils is someone else.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "See your page" })).toBeNull();
  });

  it("does not show one that ended long ago", async () => {
    // Asked for because of another one that is open.
    rememberClaims(uid, [{ id: "c1", askedAt: myClaim().askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue(
      ok([myClaim(), myClaim({ id: "c0", state: "refused", player: { ...nils, id: "p0", name: "Nil" } })]),
    );
    page();
    expect(await screen.findByText("You said you are nils")).toBeInTheDocument();
    expect(screen.queryByText("You said you are Nil")).toBeNull();
  });
});

describe("the yes, while they look at it or are back from another app", () => {
  const done = myClaim({ state: "done", moved: 12, waitingFor: [] });
  const YOURS = "12 matches, 154 runs and 6 wickets are yours now.";
  const passes = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
  /** `minutes` after they said "That's me". */
  const itIs = (minutes: number) =>
    vi.useFakeTimers({ shouldAdvanceTime: true, now: Date.parse(myClaim().askedAt) + minutes * 60_000 });
  const asked = () => vi.mocked(actions.myClaims).mock.calls.length;
  afterEach(() => {
    vi.useRealTimers();
    focusManager.setFocused(undefined);
  });

  it("is there within 20 seconds, asked for once however many show it", async () => {
    itIs(0);
    later(myClaim());
    const { rerender } = page();
    await screen.findByText(/^Waiting for/);
    await passes(7);
    // Another part of the page that comes later.
    const more = <MyClaims uid={uid} />;
    rerender(<QueryProvider><MyClaims uid={uid} />{more}{more}</QueryProvider>);
    await passes(34);
    expect(asked()).toBe(3);

    vi.mocked(actions.myClaims).mockResolvedValue(ok([done]));
    await passes(20);
    expect(screen.getAllByText(YOURS)).toHaveLength(3);
    await passes(60);
    expect(asked()).toBe(4);
  });

  it("is waited for like that for three minutes, not for as long as the page is open", async () => {
    itIs(0);
    later(myClaim());
    page();
    await screen.findByText(/^Waiting for/);
    await passes(10 * 60);
    expect(asked()).toBe(1 + 9);
  });

  it.each([
    ["three minutes after they said it", 4, myClaim()],
    ["by a clock that is an hour behind", -60, myClaim()],
    ["while it waits for a match", 1, myClaim({ state: "waits", waitingFor: [] })],
    ["once they were told no", 1, myClaim({ state: "refused", waitingFor: [] })],
  ])("is not asked for by itself %s", async (_, minutes, claim) => {
    itIs(minutes);
    later(claim);
    vi.mocked(actions.moveClaim).mockResolvedValue(ok(claim));
    page();
    await screen.findByText("You said you are nils");
    await passes(90);
    expect(asked()).toBe(1);
  });

  it("is not asked for out of sight, and at once when they are back", async () => {
    itIs(1);
    later(myClaim());
    page();
    await screen.findByText(/^Waiting for/);
    act(() => focusManager.setFocused(false));
    await passes(60);
    expect(asked()).toBe(1);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([done]));
    act(() => focusManager.setFocused(true));
    expect(await screen.findByText(YOURS)).toBeInTheDocument();
    expect(asked()).toBe(2);
  });

  it("reads their own page again, whose figures are from before it; no other page", async () => {
    later(myClaim());
    const { unmount } = page(true);
    await screen.findByText(/^Waiting for/);
    expect(router.refresh).not.toHaveBeenCalled();
    vi.mocked(actions.myClaims).mockResolvedValue(ok([done]));
    await act(() => getQueryClient().refetchQueries());
    expect(await screen.findByText(YOURS)).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    unmount();

    // Theirs before the page was opened: the figures are right.
    page(true);
    await act(async () => {});
    expect(router.refresh).toHaveBeenCalledTimes(1);

    getQueryClient().clear();
    later(myClaim());
    page();
    await screen.findByText(/^Waiting for/);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([done]));
    await act(() => getQueryClient().refetchQueries());
    await screen.findByText(YOURS);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
