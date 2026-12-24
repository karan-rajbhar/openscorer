import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { rememberClaims, rememberedClaims } from "~/lib/claims/on-device";
import type { Answer, OpenedLink } from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { juniors, myClaim, nils, nilsH } from "./examples";
import { JoinView } from "./join-view";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("~/app/players/claims", () => ({
  claimPlayer: vi.fn(),
  findMyself: vi.fn(),
  moveClaim: vi.fn(),
  myClaims: vi.fn(),
  takePlayerLink: vi.fn(),
  withdrawClaim: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({
  user: null as { id: string; user_metadata: { full_name: string } } | null,
  signInWithGoogle: vi.fn(),
  redirectError: null as { message: string } | null,
  signingIn: false,
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));

const TOKEN = "Zx9abcDEF0123456789";
const ok = <T,>(data: T): Answer<T> => ({ data, error: null });
const link = (more: Partial<OpenedLink> = {}): OpenedLink => ({
  state: "open",
  player: nils,
  from: "Ravi",
  ...more,
});

function open(opened: OpenedLink | null, more: { viewer?: string | null; error?: string } = {}) {
  return render(
    <QueryProvider>
      <JoinView
        token={TOKEN}
        url={`https://site.example/join/${TOKEN}`}
        opened={opened}
        error={more.error ?? null}
        viewer={more.viewer === undefined ? (auth.user?.id ?? null) : more.viewer}
      />
    </QueryProvider>,
  );
}

const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const button = (name: string) => screen.getByRole("button", { name });

let n = 0;
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  // Another account in each test: what is under way outlives a page.
  auth.user = { id: `user${++n}`, user_metadata: { full_name: "Nils Holm" } };
  auth.redirectError = null;
  auth.signingIn = false;
});

describe("a player's own link, signed out", () => {
  beforeEach(() => {
    auth.user = null;
  });

  it("says who it is and what they get, and signs in right here", async () => {
    auth.signInWithGoogle.mockResolvedValue({ error: null });
    open(link());
    expect(heading()).toBe("Is this you?");
    expect(screen.getByText("Ravi sent you this")).toBeInTheDocument();
    expect(screen.getByText("nils")).toBeInTheDocument();
    expect(screen.getByText("Lakeside Juniors")).toBeInTheDocument();
    expect(
      screen.getByText("12 matches, 154 runs and 6 wickets become yours, and so does the place in the squad. This cannot be undone."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    fireEvent.click(button("Continue with Google"));
    // Not by way of the sign-in page, whose address would hold the link's.
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("says why signing in did not work, also after coming back from Google", async () => {
    auth.signInWithGoogle.mockResolvedValue({ error: { message: "The window was closed." } });
    const { unmount } = open(link());
    fireEvent.click(button("Continue with Google"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The window was closed.");
    expect(button("Continue with Google")).toBeEnabled();
    unmount();

    auth.redirectError = { message: "Google refused." };
    open(link());
    expect(screen.getByRole("alert")).toHaveTextContent("Google refused.");
  });

  it("waits while it comes back from Google, then reads the link again", async () => {
    auth.signingIn = true;
    const { rerender } = open(link());
    expect(button("Signing you in")).toBeDisabled();
    auth.signingIn = false;
    auth.user = { id: "u9", user_metadata: { full_name: "Nils Holm" } };
    rerender(
      <QueryProvider>
        <JoinView token={TOKEN} url="" opened={link()} error={null} viewer={null} />
      </QueryProvider>,
    );
    // It may be theirs to send, or taken by them before.
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });
});

describe("a player's own link, signed in", () => {
  it("makes it theirs with one tap and leads to their own page", async () => {
    vi.mocked(actions.takePlayerLink).mockResolvedValue(ok(myClaim({ state: "done", moved: 12, waitingFor: [] })));
    open(link());
    expect(heading()).toBe("Is this you?");
    expect(screen.getByText("Signed in as Nils Holm")).toBeInTheDocument();
    fireEvent.click(button("That's me"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/players/${auth.user!.id}`));
    expect(actions.takePlayerLink).toHaveBeenCalledWith(TOKEN);
    expect(router.refresh).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("12 matches, 154 runs and 6 wickets are yours now.");
  });

  it("says who has to say yes when the names are too far apart", async () => {
    vi.mocked(actions.takePlayerLink).mockResolvedValue(ok(myClaim()));
    open(link());
    fireEvent.click(button("That's me"));
    expect(await screen.findByText("Waiting for Ravi or Asha for Lakeside Juniors to say yes.")).toBeInTheDocument();
    expect(heading()).toBe("You said you are nils");
    expect(button("Remind them")).toBeEnabled();
    expect(button("Take it back")).toBeEnabled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(rememberedClaims(auth.user!.id)).toHaveLength(1);
  });

  it("shows how far it is while the matches move", async () => {
    let next: (a: Answer<ReturnType<typeof myClaim>>) => void = () => {};
    vi.mocked(actions.takePlayerLink).mockResolvedValue(ok(myClaim({ state: "moving", moved: 5 })));
    vi.mocked(actions.moveClaim).mockReturnValue(
      new Promise((resolve) => {
        next = resolve;
      }),
    );
    open(link());
    fireEvent.click(button("That's me"));
    expect(await screen.findByText("5 of 12 matches are yours so far.")).toBeInTheDocument();
    await act(async () => next(ok(myClaim({ state: "done", moved: 12 }))));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
  });

  it("says that it got lost, with the button still there", async () => {
    vi.mocked(actions.takePlayerLink).mockRejectedValue(new Error("Failed to fetch"));
    open(link());
    fireEvent.click(button("That's me"));
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(button("That's me")).toBeEnabled();
  });

  it("is to be sent on by the one who made it, not taken", () => {
    open(link({ state: "own" }));
    expect(heading()).toBe("Send this to nils");
    expect(screen.getByLabelText("Message")).toHaveValue(
      `nils, your 12 matches, 154 runs and 6 wickets for Lakeside Juniors are on OpenScorer. Open this and sign in with Google, and they are yours:\nhttps://site.example/join/${TOKEN}`,
    );
    expect(screen.getByRole("link", { name: "Share on WhatsApp" })).toBeInTheDocument();
    expect(button("Copy")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "That's me" })).toBeNull();
    expect(screen.queryByText(/will run/)).toBeNull();
  });

  it("tells the one who made it which team goes along", () => {
    open(link({ state: "own", player: { ...nils, leads: ["Lakeside Juniors"] } }));
    expect(screen.getByText("Whoever opens it will run Lakeside Juniors too.")).toBeInTheDocument();
  });

  it("shows how it stands to who took it before", async () => {
    vi.mocked(actions.takePlayerLink).mockResolvedValue(
      ok(myClaim({ state: "done", moved: 12, waitingFor: [] })),
    );
    open(link({ state: "yours" }));
    expect(await screen.findByText("12 matches, 154 runs and 6 wickets are yours now.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See your page" })).toHaveAttribute("href", `/players/${auth.user!.id}`);
    // Said here, so not once more on that page.
    await waitFor(() => expect(rememberedClaims(auth.user!.id)[0]?.told).toBeGreaterThan(0));
    // They opened a link, so they stay on it.
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("a link sent after they were told no", () => {
  const no = myClaim({ state: "refused", waitingFor: [] });
  beforeEach(() => {
    rememberClaims(auth.user!.id, [{ id: no.id, askedAt: no.askedAt }]);
    vi.mocked(actions.myClaims).mockResolvedValue(ok([no]));
  });
  const loaded = async () => {
    await waitFor(() => expect(actions.myClaims).toHaveBeenCalled());
    await act(async () => {});
  };

  it("can be taken: the no does not stand in its way", async () => {
    vi.mocked(actions.takePlayerLink).mockResolvedValue(ok(myClaim({ state: "done", moved: 12, waitingFor: [] })));
    open(link());
    await loaded();
    expect(heading()).toBe("Is this you?");
    fireEvent.click(button("That's me"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/players/${auth.user!.id}`));
  });

  it("says so when the no came after it", async () => {
    vi.mocked(actions.takePlayerLink).mockResolvedValue(ok(myClaim()));
    open(link());
    await loaded();
    fireEvent.click(button("That's me"));
    await screen.findByText("Waiting for Ravi or Asha for Lakeside Juniors to say yes.");
    // Back from another app: somebody has answered.
    await act(() => getQueryClient().refetchQueries());
    expect(await screen.findByText("They say nils is someone else.")).toBeInTheDocument();
  });
});

describe("a link that does nothing any more", () => {
  const gone = (state: "used" | "over") => link({ state, player: null, from: null });

  it("has been used: signing in shows whether it was them", () => {
    auth.user = null;
    open(gone("used"));
    expect(heading()).toBe("This link has been used");
    expect(
      screen.getByText("It works once. If that was you, sign in. If not, ask whoever sent it for a new one."),
    ).toBeInTheDocument();
    expect(button("Continue with Google")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
  });

  it("has been used: until the server knows who signed in it does not say it was somebody else", () => {
    // It may have been them. Where the server never gets to know, signing in again is the way out.
    open(gone("used"), { viewer: null });
    expect(screen.queryByText(/somebody else signed in with it/)).toBeNull();
    expect(button("Continue with Google")).toBeInTheDocument();
  });

  it("says how it stands with one they found from there", async () => {
    vi.mocked(actions.findMyself).mockResolvedValue(ok([nilsH]));
    vi.mocked(actions.claimPlayer).mockResolvedValue(ok(myClaim({ player: nilsH })));
    open(gone("over"));
    fireEvent.click(button("Matches missing? Find them"));
    fireEvent.click(await screen.findByRole("button", { name: /^Nils H/ }));
    fireEvent.click(await screen.findByRole("button", { name: "That's me" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(await screen.findByRole("region", { name: "You said you are Nils H" })).toHaveTextContent("Waiting for Ravi or Asha");
  });

  it("has been used by somebody else: they can look for their matches", async () => {
    vi.mocked(actions.findMyself).mockResolvedValue(ok([nilsH]));
    open(gone("used"));
    expect(screen.getByText(/^It works once, and somebody else signed in with it\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
    // Looking costs reads, so only once it is asked for.
    expect(actions.findMyself).not.toHaveBeenCalled();
    fireEvent.click(button("Matches missing? Find them"));
    expect(await screen.findByRole("button", { name: /Nils H/ })).toBeInTheDocument();
  });

  it("is out of date, or never was one", () => {
    const { unmount } = open(gone("over"));
    expect(heading()).toBe("This link no longer works");
    expect(screen.getByText("If you are the player, ask whoever sent it for a new one.")).toBeInTheDocument();
    expect(button("Matches missing? Find them")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/dashboard");
    unmount();

    auth.user = null;
    open(gone("over"));
    expect(
      screen.getByText("If you are the player, ask whoever sent it for a new one, or sign in and look for your matches."),
    ).toBeInTheDocument();
    expect(button("Continue with Google")).toBeInTheDocument();
  });

  it("could not be read: says so, and tries again", async () => {
    open(null, { error: "Could not read the link. Try again." });
    expect(heading()).toBe("Could not open the link");
    expect(screen.getByText("Could not read the link. Try again.")).toBeInTheDocument();
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});

describe("long names", () => {
  it("may break anywhere, and all their teams are told", () => {
    const long = { ...nils, name: "Nilsaverylongnamewithoutanyspaceinit", teams: [juniors, { id: "t2", name: "Mill Owls" }], moreTeams: 2 };
    open(link({ player: long }));
    expect(screen.getByText("Lakeside Juniors · Mill Owls · 2 more")).toBeInTheDocument();
    expect(screen.getByText(long.name).closest(".wrap-anywhere")).not.toBeNull();
  });
});
