import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { isPutAway, noteNewAccount, rememberedClaims } from "~/lib/claims/on-device";
import type { Answer } from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { myClaim, nils, nilsH } from "./examples";
import { FindMyself } from "./find-myself";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("~/app/players/claims", () => ({
  claimPlayer: vi.fn(),
  findMyself: vi.fn(),
  moveClaim: vi.fn(),
  myClaims: vi.fn(),
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
const toast = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const ok = <T,>(data: T): Answer<T> => ({ data, error: null });
const QUESTION = "Is one of these you?";
const DONE = myClaim({ state: "done", moved: 12, waitingFor: [] });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

let n = 0;
let uid = "";
const page = (props: { noMatches: boolean; offered?: boolean }) =>
  render(
    <QueryProvider>
      <FindMyself uid={uid} {...props} />
    </QueryProvider>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  uid = `user${++n}`;
  vi.mocked(actions.findMyself).mockResolvedValue(ok([nils, nilsH]));
  vi.mocked(actions.myClaims).mockResolvedValue(ok([]));
});

describe("a new account", () => {
  it("is asked by itself, with what each one did", async () => {
    noteNewAccount(uid);
    page({ noMatches: true });
    expect(await screen.findByRole("heading", { name: QUESTION })).toBeInTheDocument();
    expect(button(/^nils/)).toHaveTextContent("Lakeside Juniors · 12 matches, 154 runs, 6 wickets");
    expect(button(/^Nils H/)).toHaveTextContent("Mill Owls · 1 match");
  });

  it("hears nothing where nobody is called like them, and is not looked for again that day", async () => {
    noteNewAccount(uid);
    vi.mocked(actions.findMyself).mockResolvedValue(ok([]));
    const { unmount } = page({ noMatches: false });
    await waitFor(() => expect(isPutAway(uid)).toBe(true));
    expect(screen.queryByText("Nobody found by your name")).toBeNull();
    unmount();
    getQueryClient().clear();
    page({ noMatches: false });
    await act(async () => {});
    expect(actions.findMyself).toHaveBeenCalledTimes(1);
  });

  it("is not told that it could not be looked up: they did not ask", async () => {
    noteNewAccount(uid);
    vi.mocked(actions.findMyself).mockRejectedValue(new Error("Failed to fetch"));
    page({ noMatches: true });
    // What anybody without matches is offered is there instead.
    expect(await screen.findByText("Played before you signed in?")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("everybody else", () => {
  it("is never asked by itself, and costs nothing", async () => {
    const { container } = page({ noMatches: false });
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
    expect(actions.findMyself).not.toHaveBeenCalled();
    expect(actions.myClaims).not.toHaveBeenCalled();
  });

  it("is offered it without matches, and looks once they ask", async () => {
    page({ noMatches: true });
    expect(await screen.findByRole("heading", { name: "Played before you signed in?" })).toBeInTheDocument();
    expect(actions.findMyself).not.toHaveBeenCalled();
    fireEvent.click(button("Find my matches"));
    expect(await screen.findByRole("heading", { name: QUESTION })).toBeInTheDocument();
  });

  it("finds it on their own page with matches too", async () => {
    page({ noMatches: false, offered: true });
    fireEvent.click(await screen.findByRole("button", { name: "Matches missing? Find them" }));
    expect(await screen.findByRole("heading", { name: QUESTION })).toBeInTheDocument();
  });

  it("is told that nobody was found, and where to look themselves", async () => {
    vi.mocked(actions.findMyself).mockResolvedValue(ok([]));
    page({ noMatches: false, offered: true });
    fireEvent.click(button("Matches missing? Find them"));
    expect(await screen.findByRole("heading", { name: "Nobody found by your name" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Search" })).toHaveAttribute("href", "/search");
    fireEvent.click(button("Close"));
    expect(button("Matches missing? Find them")).toBeInTheDocument();
  });

  it("is told when it could not be looked up, and can try again", async () => {
    vi.mocked(actions.findMyself).mockRejectedValueOnce(new Error("Failed to fetch"));
    page({ noMatches: false, offered: true });
    fireEvent.click(button("Matches missing? Find them"));
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    fireEvent.click(button("Try again"));
    expect(await screen.findByRole("heading", { name: QUESTION })).toBeInTheDocument();
  });
});

describe("the answer", () => {
  it("'None of these' puts it away on this device, but not on their own page", async () => {
    noteNewAccount(uid);
    const { unmount } = page({ noMatches: true });
    fireEvent.click(await screen.findByRole("button", { name: "None of these" }));
    await waitFor(() => expect(screen.queryByText(QUESTION)).toBeNull());
    expect(screen.queryByText("Played before you signed in?")).toBeNull();
    unmount();
    page({ noMatches: true, offered: true });
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(button("Matches missing? Find them")).toBeInTheDocument();
  });

  it("'That's me' waits for a yes, and the player is marked as asked", async () => {
    vi.mocked(actions.claimPlayer).mockResolvedValue(ok(myClaim()));
    page({ noMatches: false, offered: true });
    fireEvent.click(button("Matches missing? Find them"));
    fireEvent.click(await screen.findByRole("button", { name: /^nils/ }));
    const dialog = await screen.findByRole("dialog", { name: "Is this you?" });
    expect(dialog).toHaveTextContent("12 matches, 154 runs and 6 wickets become yours, and so does the place in the squad. This cannot be undone.");
    expect(within(dialog).getByRole("link", { name: "See the matches" })).toHaveAttribute("href", "/players/p1");
    fireEvent.click(within(dialog).getByRole("button", { name: "That's me" }));
    expect(await within(dialog).findByText("Waiting for Ravi or Asha for Lakeside Juniors to say yes.")).toBeInTheDocument();
    expect(actions.claimPlayer).toHaveBeenCalledWith("p1");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(button(/^nils/)).toHaveTextContent("Asked");
    expect(button(/^Nils H/)).not.toHaveTextContent("Asked");
  });

  it.each(["at once", "in three rounds"])("'That's me' done %s leads to their own page, and leaves no dialog on it", async (how) => {
    if (how === "at once") {
      vi.mocked(actions.claimPlayer).mockResolvedValue(ok(DONE));
    } else {
      const moving = (moved: number) => ok(myClaim({ state: "moving", moved, waitingFor: [] }));
      vi.mocked(actions.claimPlayer).mockResolvedValue(moving(4));
      vi.mocked(actions.moveClaim).mockResolvedValueOnce(moving(8)).mockResolvedValue(ok(DONE));
    }
    page({ noMatches: false, offered: true });
    fireEvent.click(button("Matches missing? Find them"));
    fireEvent.click(await screen.findByRole("button", { name: /^nils/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "That's me" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/players/${uid}`));
    expect(toast.success).toHaveBeenCalledWith("12 matches, 154 runs and 6 wickets are yours now.");
    expect(rememberedClaims(uid)[0]?.told).toBeGreaterThan(0);
    // It may be the page they are on already.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closing it while it is sent loses nothing, and leads nowhere by surprise", async () => {
    let answer: (a: Answer<ReturnType<typeof myClaim>>) => void = () => {};
    vi.mocked(actions.claimPlayer).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    page({ noMatches: false, offered: true });
    fireEvent.click(button("Matches missing? Find them"));
    fireEvent.click(await screen.findByRole("button", { name: /^nils/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "That's me" }));
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Opened again it is still being sent: a second tap would send nothing.
    fireEvent.click(button(/^nils/));
    expect(within(await screen.findByRole("dialog")).getByRole("button", { name: "That's me" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => answer(ok(myClaim({ state: "done", moved: 12, waitingFor: [] }))));
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalled();
    // Nobody has told them yet: the next page of theirs does.
    expect(rememberedClaims(uid)).toEqual([{ id: "c1", askedAt: myClaim().askedAt }]);
    // Those who are theirs now are no longer asked about.
    await waitFor(() => expect(screen.queryByRole("button", { name: /^nils/ })).toBeNull());
  });

  it("once the only one found is theirs it does not say that nobody was", async () => {
    vi.mocked(actions.findMyself).mockResolvedValue(ok([nils]));
    vi.mocked(actions.claimPlayer).mockResolvedValue(ok(myClaim()));
    const isTheirs = async () => {
      fireEvent.click(await screen.findByRole("button", { name: /^nils/ }));
      fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "That's me" }));
      await screen.findByText(/^Waiting for/);
      vi.mocked(actions.myClaims).mockResolvedValue(ok([DONE]));
      await act(() => getQueryClient().refetchQueries({ queryKey: ["my-claims"] }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    };
    // Home: what became theirs is said above.
    const home = page({ noMatches: true });
    fireEvent.click(button("Find my matches"));
    await isTheirs();
    expect(home.container).toBeEmptyDOMElement();
    home.unmount();

    // Their own page, where it can be asked again, and is then looked up anew.
    getQueryClient().clear();
    vi.mocked(actions.myClaims).mockResolvedValue(ok([]));
    page({ noMatches: true, offered: true });
    fireEvent.click(button("Find my matches"));
    await isTheirs();
    expect(screen.queryByText("Played before you signed in?")).toBeNull();
    expect(actions.findMyself).toHaveBeenCalledTimes(2);
    vi.mocked(actions.findMyself).mockRejectedValueOnce(new Error("Failed to fetch"));
    fireEvent.click(button("Matches missing? Find them"));
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    vi.mocked(actions.findMyself).mockResolvedValue(ok([nilsH]));
    fireEvent.click(button("Try again"));
    expect(await screen.findByRole("button", { name: /^Nils H/ })).toBeInTheDocument();
    expect(actions.findMyself).toHaveBeenCalledTimes(4);
  });

  it("and on their page read again since, one tap looks once more", async () => {
    vi.mocked(actions.findMyself).mockResolvedValue(ok([nils]));
    vi.mocked(actions.claimPlayer).mockResolvedValue(ok(DONE));
    const { unmount } = page({ noMatches: true, offered: true });
    fireEvent.click(button("Find my matches"));
    fireEvent.click(await screen.findByRole("button", { name: /^nils/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "That's me" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    unmount();

    vi.mocked(actions.findMyself).mockResolvedValue(ok([]));
    page({ noMatches: false, offered: true });
    fireEvent.click(button("Matches missing? Find them"));
    expect(await screen.findByText("Nobody found by your name")).toBeInTheDocument();
    expect(actions.findMyself).toHaveBeenCalledTimes(2);
  });

  it("says in words why it cannot be them", async () => {
    vi.mocked(actions.claimPlayer).mockResolvedValue({
      data: null,
      error: "You and nils both played in one match, so that is someone else.",
    });
    page({ noMatches: false, offered: true });
    fireEvent.click(button("Matches missing? Find them"));
    fireEvent.click(await screen.findByRole("button", { name: /^nils/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "That's me" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You and nils both played in one match, so that is someone else.");
  });
});
