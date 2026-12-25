import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const state = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  alone: vi.fn(),
  unsent: 0,
  deleteOwnAccount: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => "the database" }));
vi.mock("~/lib/firebase/rpc/delete-account", () => ({ runAlone: state.alone }));
vi.mock("~/app/account/actions", () => ({ deleteOwnAccount: state.deleteOwnAccount }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ signOut: state.signOut }) }));
vi.mock("~/lib/offline-queue", () => ({ getTotalPendingCount: () => state.unsent }));

import DeleteAccountPage from "./page";

const open = async () => render(await DeleteAccountPage());
const word = () => screen.getByLabelText('Type "delete" to confirm');
const button = () => screen.getByRole("button", { name: "Delete my account" });
const type = (text: string) => fireEvent.change(word(), { target: { value: text } });
const submit = () => act(async () => void fireEvent.submit(word().closest("form")!));

beforeEach(() => {
  vi.clearAllMocks();
  state.user = { id: "u1", email: "nils@example.com" };
  state.unsent = 0;
  state.alone.mockResolvedValue([]);
  state.deleteOwnAccount.mockResolvedValue({ success: true, error: null });
  state.signOut.mockResolvedValue(undefined);
});

describe("deleting an account on the site", () => {
  it("tells whoever is not signed in how it is done, what goes and what stays", async () => {
    state.user = null;
    await open();
    // Twice in the page: one for phones, one for wider screens.
    expect(screen.getAllByRole("heading", { level: 1, name: "Delete your account" })).toHaveLength(2);
    // Named as in the store, and as the site is.
    expect(screen.getByText(/the OpenScorer app and for openscorer\.in/)).toBeInTheDocument();
    for (const title of ["What goes", "What stays", "How to delete it"]) expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText(/up to 14 days/)).toBeInTheDocument();
    expect(screen.getByText(/"Former player", without a photo or a page/)).toBeInTheDocument();
    expect(screen.getByText(/support@openscorer\.in/)).toBeInTheDocument();
    // `again`: the browser may still hold the cookie of an account that has gone.
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth/login?redirect=%2Faccount%2Fdelete&again=1");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(state.alone).not.toHaveBeenCalled();
  });

  it("names whose it is, and what nobody else runs, with the way to each", async () => {
    state.alone.mockResolvedValue([
      { kind: "matches", id: "m1", name: "Reds v Blues" },
      { kind: "teams", id: "t1", name: "Reds" },
      ...["c1", "c2", "c3"].map((id) => ({ kind: "clubs", id, name: `Club ${id}` })),
      { kind: "tournaments", id: "s1", name: "Summer Cup" },
    ]);
    await open();
    expect(state.alone).toHaveBeenCalledWith("the database", "u1");
    expect(screen.getByText("nils@example.com")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Only you run these" });
    expect(within(list).getAllByRole("link").map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["/matches/m1", "Reds v BluesLive match"],
      ["/teams/t1", "RedsTeam"],
      ...["c1", "c2", "c3"].map((id) => [`/clubs/${id}`, `Club ${id}Club`]),
    ]);
    fireEvent.click(within(list).getByRole("button", { name: "Show all 6" }));
    expect(within(list).getAllByRole("link").at(-1)).toHaveAttribute("href", "/tournaments/s1");
  });

  it("is held up neither by that nor when it cannot be read", async () => {
    state.alone.mockRejectedValue(new Error("no answer"));
    await open();
    expect(screen.getByText(/Could not load what only you run/)).toBeInTheDocument();
    type("delete");
    expect(button()).toBeEnabled();
  });

  it("names the balls of this phone that were not sent", async () => {
    state.unsent = 3;
    await open();
    expect(screen.getByText(/3 balls scored here have not been sent/)).toBeInTheDocument();
  });

  it("asks for the word, and does it once", async () => {
    const answer = vi.fn<(done: { success: boolean; error: null }) => void>();
    state.deleteOwnAccount.mockReturnValue(new Promise((resolve) => void answer.mockImplementation(resolve)));
    await open();
    expect(button()).toBeDisabled();
    type("delet");
    await submit();
    expect(state.deleteOwnAccount).not.toHaveBeenCalled();
    type(" Delete ");
    await submit();
    await submit();
    expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();
    expect(state.signOut).not.toHaveBeenCalled();
    await act(async () => answer({ success: true, error: null }));
    expect(state.deleteOwnAccount).toHaveBeenCalledExactlyOnceWith(" Delete ");
    expect(toast.success).toHaveBeenCalledExactlyOnceWith("Your account is deleted");
    // As by hand: the cookie, what is kept in the browser, and off to the start.
    expect(state.signOut).toHaveBeenCalledExactlyOnceWith();
  });

  it.each([
    ["the server's reason", () => Promise.resolve({ success: false, error: "We could not finish that" }), "We could not finish that"],
    ["our own words without a network", () => Promise.reject(new TypeError("fetch failed")), "Could not reach the server. Try again."],
  ])("says %s, keeps what was typed and can be tapped again", async (_, answer, said) => {
    state.deleteOwnAccount.mockImplementationOnce(answer);
    await open();
    type("delete");
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(said);
    expect(word()).toHaveValue("delete");
    expect(state.signOut).not.toHaveBeenCalled();
    await submit();
    expect(state.signOut).toHaveBeenCalledOnce();
  });
});
