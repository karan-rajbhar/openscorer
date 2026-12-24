import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { TabsContent, TabsList, TabsTrigger, UrlTabs } from "~/components/ui/tabs";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { myClaim, nils, nilsH } from "./examples";
import { WhichOne } from "./which-one";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", async () => ({ ...(await import("~/test/search-params")), useRouter: () => router }));
vi.mock("~/app/players/claims", () => ({
  claimPlayer: vi.fn(),
  moveClaim: vi.fn(),
  myClaims: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: null as { id: string; user_metadata?: { full_name?: string } } | null }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const shareText = vi.hoisted(() => vi.fn());
vi.mock("~/lib/share-match", () => ({ shareText }));

const QUESTION = "Which one are you?";
/** On its tab of the team's page: another tab takes it away, and back it is a new one. */
const page = (me = "1", { inSquad = false, players = [nils, nilsH] } = {}) => {
  window.history.replaceState(null, "", `/teams/t1?tab=squad&me=${me}`);
  return render(
    <QueryProvider>
      <UrlTabs defaultValue="squad" fallback="matches">
        <TabsList>
          <TabsTrigger value="matches">Matches</TabsTrigger>
          <TabsTrigger value="squad">Squad</TabsTrigger>
        </TabsList>
        <TabsContent value="matches" />
        <TabsContent value="squad">
          <WhichOne team={{ id: "t1", name: "Lakeside Juniors" }} inSquad={inSquad} players={players} />
        </TabsContent>
      </UrlTabs>
    </QueryProvider>,
  );
};
async function toMatchesAndBack() {
  for (const name of ["Matches", "Squad"]) {
    fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
    await act(async () => {});
  }
}
async function close() {
  fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  auth.user = null;
});

describe("by the link in the team's group", () => {
  it("shows the players without an account by what they did, not by the team they share", () => {
    page();
    expect(screen.getByRole("heading", { name: QUESTION, level: 3 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^nils/ })).toHaveTextContent("12 matches, 154 runs, 6 wickets");
    expect(screen.queryByText(/Lakeside Juniors/)).toBeNull();
  });

  it("signed out: a tap leads through signing in, and back to the same name", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: /^nils/ }));
    expect(router.push).toHaveBeenCalledWith(
      `/auth/login?redirect=${encodeURIComponent("/teams/t1?tab=squad&me=p1")}`,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("back from signing in: asks about the one they tapped, once", async () => {
    auth.user = { id: "u1" };
    page("p1");
    const dialog = await screen.findByRole("dialog", { name: "Is this you?" });
    expect(dialog).toHaveTextContent("nils");
    expect(dialog).toHaveTextContent("so does the place in the squad. This cannot be undone.");
    await close();
    expect(window.location.search).toBe("?tab=squad&me=1");
    await toMatchesAndBack();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(QUESTION)).toBeInTheDocument();
    // The page reads nothing for that, and says nothing without a tap.
    expect(actions.claimPlayer).not.toHaveBeenCalled();
  });

  it("asks about nobody when that player is somebody by now", () => {
    auth.user = { id: "u1" };
    page("p9");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(QUESTION)).toBeInTheDocument();
  });

  it("'None of these' helps them into the squad with the account they have, and is not asked again", async () => {
    auth.user = { id: "u1", user_metadata: { full_name: "Nils Holm" } };
    page();
    fireEvent.click(screen.getByRole("button", { name: "None of these" }));
    await toMatchesAndBack();
    expect(screen.queryByText(QUESTION)).toBeNull();
    const card = screen.getByRole("region", { name: "Not in the squad yet?" });
    expect(card).toHaveTextContent("Ask whoever runs Lakeside Juniors to add you. They find you as Nils Holm.");
    fireEvent.click(within(card).getByRole("button", { name: "Ask them" }));
    expect(shareText).toHaveBeenCalledWith(expect.stringMatching(/^Please add me to Lakeside Juniors .+ Nils Holm\.\n.+\/teams\/t1\?tab=squad$/));

    fireEvent.click(within(card).getByRole("button", { name: "Not now" }));
    expect(screen.queryByText("Not in the squad yet?")).toBeNull();
    expect(window.location.search).toBe("?tab=squad");
  });

  it("says that too when everybody in the squad has an account", () => {
    auth.user = { id: "u1", user_metadata: { full_name: "Nils Holm" } };
    page("1", { players: [] });
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByText("Not in the squad yet?")).toBeInTheDocument();
  });

  it("signed out, 'None of these' leads through signing in to it: added by name only they would be there twice one day", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: "None of these" }));
    expect(screen.getByRole("region", { name: "Not in the squad yet?" })).toHaveTextContent("Sign in, and whoever runs Lakeside Juniors can add you.");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/auth/login?redirect=${encodeURIComponent("/teams/t1?tab=squad&me=none")}`);
  });

  it("'None of these' leaves the squad alone for who is in it", () => {
    auth.user = { id: "u1" };
    page("1", { inSquad: true });
    fireEvent.click(screen.getByRole("button", { name: "None of these" }));
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.queryByText("Not in the squad yet?")).toBeNull();
    expect(window.location.search).toBe("?tab=squad");
  });

  it("'None of these' and one that was asked for are not asked about again with the tab", async () => {
    auth.user = { id: "u1" };
    vi.mocked(actions.claimPlayer).mockResolvedValue({ data: myClaim(), error: null });
    page("p1");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "That's me" }));
    await screen.findByText(/^Waiting for/);
    await close();
    await toMatchesAndBack();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /^nils/ })).toHaveTextContent("Asked");

    fireEvent.click(screen.getByRole("button", { name: "None of these" }));
    await toMatchesAndBack();
    expect(screen.queryByText(QUESTION)).toBeNull();
    // They wait to be one of them.
    expect(screen.queryByText("Not in the squad yet?")).toBeNull();
  });

  it("leaves out who is theirs by now, with the good news still open", async () => {
    auth.user = { id: "u2" };
    vi.mocked(actions.claimPlayer).mockResolvedValue({ data: myClaim(), error: null });
    page();
    fireEvent.click(screen.getByRole("button", { name: /^nils/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "That's me" }));
    await within(dialog).findByText(/^Waiting for/);
    vi.mocked(actions.myClaims).mockResolvedValue({ data: [myClaim({ state: "done", moved: 12, waitingFor: [] })], error: null });
    await act(() => getQueryClient().refetchQueries());
    expect(await within(dialog).findByText("12 matches, 154 runs and 6 wickets are yours now.")).toBeInTheDocument();
    await close();
    expect(screen.queryByRole("button", { name: /^nils/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Nils H/ })).toBeInTheDocument();
  });
});
