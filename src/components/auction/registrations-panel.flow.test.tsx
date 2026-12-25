import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: { id: "org" } }) }));
vi.mock("~/lib/player-lookup", () => ({ lookUpPlayers: vi.fn() }));

import { MemoryDataSource } from "~/lib/firebase/datasource";

const state = { ds: new MemoryDataSource(), uid: "org" as string | null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.uid ? { id: state.uid } : null },
      }),
    },
  }),
}));
vi.mock("~/lib/firebase/server-ds", () => ({
  serverDataSource: () => state.ds,
}));

import { toast } from "sonner";
import { auctionOf, poolOf } from "~/lib/auction/parse";
import {
  createAuction,
  setRegistrationOpen,
  submitRegistration,
} from "~/lib/auction/store";
import {
  AUCTION_POOL,
  AUCTION_REGISTRATIONS,
  AUCTIONS,
} from "~/lib/auction/types";
import { lookUpPlayers } from "~/lib/player-lookup";
import { RegistrationsPanel } from "./registrations-panel";

/**
 * The organiser's panel on the real server actions and store, with only
 * the session, Firestore (in memory) and the player search mocked: a
 * registration from the public form becomes a player in the pool, or the
 * player it already is, by a decision made here.
 */

const T = "tournament-1";

const pool = async () =>
  poolOf(await state.ds.getById(AUCTION_POOL, T))?.players ?? [];
const statusOf = (name: string) =>
  state.ds.all(AUCTION_REGISTRATIONS).find((r) => r.name === name)?.status;

async function review(name: string) {
  fireEvent.click(
    await screen.findByRole("button", { name: `Review ${name}` }),
  );
  return within(screen.getByRole("group", { name: `Decide on ${name}` }));
}

function renderPanel(open = true) {
  return render(
    <RegistrationsPanel
      tournamentId={T}
      tournamentName="Sunday League"
      open={open}
      canChange
    />,
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  state.uid = "org";
  state.ds = new MemoryDataSource({
    users: [
      { id: "org", full_name: "Organiser" },
      { id: "u1", full_name: "Ravi Kumar", username: "ravi" },
    ],
    tournaments: [
      { id: T, name: "Sunday League", created_by: "org", club_id: null },
    ],
  });
  await createAuction(state.ds, "org", T);
  await setRegistrationOpen(state.ds, "org", T, true);
  await submitRegistration(state.ds, T, {
    name: "Ravi Kumar",
    role: "bowler",
    batting_hand: "left",
    note: "Sundays only",
  });
  vi.mocked(lookUpPlayers).mockResolvedValue({ players: [], more: false });
});

describe("the organiser's registrations, down to the documents", () => {
  it("adds a registration as a new player with what they said of themselves", async () => {
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText("Nobody on OpenScorer matches “Ravi Kumar”.");
    fireEvent.click(row.getByRole("button", { name: "Add as a new player" }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ravi Kumar added to the player list",
      ),
    );
    const players = await pool();
    expect(players).toEqual([
      expect.objectContaining({
        name: "Ravi Kumar",
        role: "bowler",
        batting_hand: "left",
      }),
    ]);
    // A new profile was made for them, by the organiser's decision.
    expect(players[0]!.id).not.toBe("u1");
    expect(state.ds.all("users")).toHaveLength(3);
    expect(statusOf("Ravi Kumar")).toBe("approved");
    // The list was read again: nobody is waiting now.
    expect(await screen.findByText("Nobody is waiting.")).toBeInTheDocument();
    expect(screen.getByText("Added")).toBeInTheDocument();
  });

  it("puts the existing player in the pool, and makes no second profile", async () => {
    vi.mocked(lookUpPlayers).mockResolvedValue({
      players: [{ id: "u1", name: "Ravi Kumar", username: "ravi", matches: 9 }],
      more: false,
    });
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText(/Ravi Kumar is already on OpenScorer/);
    fireEvent.click(
      row.getByRole("button", { name: "This is an existing player" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: /@ravi · 9 matches/ }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ravi Kumar added to the player list",
      ),
    );
    expect((await pool()).map((p) => p.id)).toEqual(["u1"]);
    expect(state.ds.all("users")).toHaveLength(2);
    expect(state.ds.all(AUCTION_REGISTRATIONS)[0]).toMatchObject({
      status: "approved",
      player_id: "u1",
      decided_by: "org",
    });
  });

  it("asks for a name where only a number was sent in", async () => {
    const [row] = state.ds.all(AUCTION_REGISTRATIONS);
    await state.ds.update(AUCTION_REGISTRATIONS, row!.id, {
      name: "98765 43210",
    });
    renderPanel();
    const decision = await review("98765 43210");
    const add = decision.getByRole("button", { name: "Add as a new player" });
    expect(add).toBeDisabled();
    const name = decision.getByLabelText("Their name");
    expect(name).toHaveAccessibleDescription(
      "A number or an address was sent in, not a name.",
    );
    fireEvent.change(name, { target: { value: "Asha Rao" } });
    // Looked up by that, as any other name is.
    await waitFor(() => expect(add).toBeEnabled());
    expect(vi.mocked(lookUpPlayers).mock.calls.map(([query]) => query)).toEqual(
      ["Asha Rao"],
    );
    fireEvent.click(add);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Asha Rao added to the player list",
      ),
    );
    expect((await pool()).map((p) => p.name)).toEqual(["Asha Rao"]);
  });

  it("rejects a registration without touching the pool", async () => {
    renderPanel();
    const row = await review("Ravi Kumar");
    fireEvent.click(row.getByRole("button", { name: "Reject" }));
    const question = within(await screen.findByRole("dialog"));
    fireEvent.click(question.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(statusOf("Ravi Kumar")).toBe("rejected"));
    expect(await pool()).toEqual([]);
    expect(state.ds.all("users")).toHaveLength(2);
    expect(await screen.findByText("Rejected")).toBeInTheDocument();
  });

  it("lets another organiser's decision stand, and says whose it was", async () => {
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText("Nobody on OpenScorer matches “Ravi Kumar”.");
    // As the other one's screen leaves it.
    const { id } = state.ds.all(AUCTION_REGISTRATIONS)[0]!;
    await state.ds.update(AUCTION_REGISTRATIONS, id, {
      status: "rejected",
      decided_by: "other",
    });
    fireEvent.click(row.getByRole("button", { name: "Add as a new player" }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith(
        "Another organiser left Ravi Kumar out",
      ),
    );
    expect(await pool()).toEqual([]);
    expect(state.ds.all("users")).toHaveLength(2);
    expect(await screen.findByText("Nobody is waiting.")).toBeInTheDocument();
  });

  it("closes and opens the link on the auction itself", async () => {
    const isOpen = async () =>
      auctionOf(await state.ds.getById(AUCTIONS, T))!.registration_open;
    renderPanel();
    fireEvent.click(
      await screen.findByRole("button", { name: "Close registration" }),
    );
    await screen.findByRole("button", { name: "Open registration" });
    expect(await isOpen()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Open registration" }));
    await screen.findByRole("button", { name: "Close registration" });
    expect(await isOpen()).toBe(true);
  });

  it("shows nobody's registrations to someone who is not an organiser", async () => {
    state.uid = "u1";
    renderPanel();
    const failed = await screen.findByRole("alert");
    expect(failed).toHaveTextContent("Could not load registrations");
    expect(failed).toHaveTextContent(
      "Only the tournament's organisers can change the auction",
    );
    expect(screen.queryByText("Ravi Kumar")).toBeNull();

    state.uid = null;
    fireEvent.click(within(failed).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You must be logged in",
    );
  });
});
