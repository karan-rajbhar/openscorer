import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import {
  approveAuctionRegistration,
  getAuctionRegistrations,
  rejectAuctionRegistration,
  setAuctionRegistrationOpen,
} from "~/app/tournaments/auction-actions";
import {
  MAX_LISTED_DECIDED,
  MAX_LISTED_WAITING,
  type AuctionRegistration,
} from "~/lib/auction/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import type { FoundPlayer } from "~/lib/player-search";
import { RegistrationsPanel } from "./registrations-panel";

vi.mock("~/app/tournaments/auction-actions", () => ({
  getAuctionRegistrations: vi.fn(),
  approveAuctionRegistration: vi.fn(),
  rejectAuctionRegistration: vi.fn(),
  setAuctionRegistrationOpen: vi.fn(),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: { id: "org" } }) }));
vi.mock("~/lib/player-lookup", () => ({ lookUpPlayers: vi.fn() }));

const T = "t1";

function registration(
  id: string,
  name: string,
  over: Partial<AuctionRegistration> = {},
): AuctionRegistration {
  return {
    id,
    auction_id: T,
    name,
    role: null,
    batting_hand: null,
    bowling_style: null,
    note: null,
    status: "pending",
    player_id: null,
    decided_by: null,
    created_at: "2026-12-12T09:30:00.000Z",
    updated_at: "2026-12-12T09:30:00.000Z",
    ...over,
  };
}

const RAVI = registration("r1", "Ravi Kumar", {
  role: "bowler",
  batting_hand: "left",
  bowling_style: "left_arm_orthodox",
  note: "Free on Sundays",
});
const ASHA = registration("r2", "Asha Rao");
const OLD = registration("r3", "Old One", {
  status: "approved",
  player_id: "u9",
});
const GONE = registration("r4", "Gone Away", { status: "rejected" });

const listed = (rows: AuctionRegistration[]) => ({ data: rows, error: null });
const refused = (error: string) => ({ data: null, error });
const found = (players: FoundPlayer[]) => ({ players, more: false });

/** The same player the search finds under the registered name. */
const SAME_NAME: FoundPlayer = {
  id: "u1",
  name: "Ravi Kumar",
  username: "ravi",
  matches: 12,
};

function renderPanel(
  props: Partial<Parameters<typeof RegistrationsPanel>[0]> = {},
) {
  return render(
    <RegistrationsPanel
      tournamentId={T}
      tournamentName="Sunday League"
      open
      canChange
      {...props}
    />,
  );
}

/** Opens a waiting registration's decision and returns its group. */
async function review(name: string) {
  fireEvent.click(
    await screen.findByRole("button", { name: `Review ${name}` }),
  );
  return within(screen.getByRole("group", { name: `Decide on ${name}` }));
}

/** Rejects them, and says yes to the question. */
async function reject(row: Awaited<ReturnType<typeof review>>) {
  fireEvent.click(row.getByRole("button", { name: "Reject" }));
  const question = within(await screen.findByRole("dialog"));
  fireEvent.click(question.getByRole("button", { name: "Reject" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAuctionRegistrations).mockResolvedValue(listed([RAVI, ASHA]));
  vi.mocked(approveAuctionRegistration).mockResolvedValue({
    data: { added: 1, skipped: [] },
    error: null,
  });
  vi.mocked(rejectAuctionRegistration).mockResolvedValue({
    data: true,
    error: null,
  });
  vi.mocked(setAuctionRegistrationOpen).mockResolvedValue({
    data: true,
    error: null,
  });
  vi.mocked(lookUpPlayers).mockResolvedValue(found([]));
});

describe("the registrations", () => {
  it("lists the waiting ones first, with what each sent, then the decided", async () => {
    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      listed([OLD, RAVI, GONE, ASHA]),
    );
    renderPanel();
    expect(
      screen.getByRole("status", { name: "Loading registrations" }),
    ).toBeInTheDocument();
    await screen.findByText("Ravi Kumar");
    expect(getAuctionRegistrations).toHaveBeenCalledTimes(1);
    expect(getAuctionRegistrations).toHaveBeenCalledWith(T);

    const names = screen
      .getAllByRole("listitem", { hidden: true })
      .map((row) => row.querySelector("p")?.textContent);
    expect(names).toEqual(["Ravi Kumar", "Asha Rao", "Old One", "Gone Away"]);

    const ravi = screen.getByText("Ravi Kumar").closest("li")!;
    expect(ravi).toHaveTextContent(
      "Bowler · Left-hand bat · Left-arm orthodox",
    );
    expect(ravi).toHaveTextContent("Note: Free on Sundays");
    expect(ravi).toHaveTextContent(/Sent \w{3} 12 Dec, \d\d:\d\d/);

    const decided = screen.getByText("Already decided").closest("details")!;
    expect(
      within(decided).getByText("Old One").closest("li"),
    ).toHaveTextContent("Added");
    expect(
      within(decided).getByText("Gone Away").closest("li"),
    ).toHaveTextContent("Rejected");
    // No search until a registration is opened.
    expect(lookUpPlayers).not.toHaveBeenCalled();
  });

  it("says so when nobody has registered", async () => {
    vi.mocked(getAuctionRegistrations).mockResolvedValue(listed([]));
    renderPanel();
    expect(
      await screen.findByText("Nobody has registered yet."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Already decided")).toBeNull();
  });

  it("says so where there may be more than it was given", async () => {
    const many = (n: number, over: Partial<AuctionRegistration> = {}) =>
      Array.from({ length: n }, (_, i) =>
        registration(`${over.status ?? "w"}${i}`, `Player ${i}`, over),
      );
    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      listed([
        ...many(MAX_LISTED_WAITING),
        ...many(MAX_LISTED_DECIDED, { status: "rejected" }),
      ]),
    );
    renderPanel();
    expect(await screen.findByText("200+")).toBeInTheDocument();
    expect(
      screen.getByText("200 are shown at once. Others come as you decide."),
    ).toBeInTheDocument();
    expect(screen.getByText("50+")).toBeInTheDocument();
    expect(
      screen.getByText(
        "These are some of them. All who were added are under Players.",
      ),
    ).toBeInTheDocument();
  });

  it("counts them where it has them all", async () => {
    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      listed([RAVI, ASHA, OLD]),
    );
    renderPanel();
    expect(await screen.findByText("2")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.queryByText(/shown at once|some of them/)).toBeNull();
  });

  it("says it could not load, never that nobody registered, and tries again", async () => {
    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      refused("Only the tournament's organisers can change the auction"),
    );
    renderPanel();
    const failed = await screen.findByRole("alert");
    expect(failed).toHaveTextContent("Could not load registrations");
    // The action's own words.
    expect(failed).toHaveTextContent(
      "Only the tournament's organisers can change the auction",
    );
    expect(screen.queryByText("Nobody has registered yet.")).toBeNull();
    expect(screen.queryByText("Waiting for a decision")).toBeNull();

    vi.mocked(getAuctionRegistrations).mockResolvedValue(listed([RAVI]));
    fireEvent.click(within(failed).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Ravi Kumar")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(getAuctionRegistrations).toHaveBeenCalledTimes(2);
  });

  it("says it could not load when the server did not answer", async () => {
    vi.mocked(getAuctionRegistrations).mockRejectedValue(new Error("offline"));
    renderPanel();
    const failed = await screen.findByRole("alert");
    expect(failed).toHaveTextContent("Could not load registrations");
    expect(failed).toHaveTextContent("Check your connection and try again.");
    expect(
      within(failed).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("reads them again on Refresh", async () => {
    renderPanel();
    await screen.findByText("Ravi Kumar");
    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      listed([registration("r5", "New Arrival"), RAVI, ASHA]),
    );
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("New Arrival")).toBeInTheDocument();
    expect(getAuctionRegistrations).toHaveBeenCalledTimes(2);
  });
});

describe("deciding on a registration", () => {
  it("looks the name up when the row is opened, and only then", async () => {
    let answer: (result: {
      players: FoundPlayer[];
      more: boolean;
    }) => void = () => {};
    vi.mocked(lookUpPlayers).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderPanel();
    const row = await review("Ravi Kumar");
    // Still looking is said, and a new player waits for the answer.
    expect(
      row.getByText("Looking for “Ravi Kumar” on OpenScorer"),
    ).toBeInTheDocument();
    expect(
      row.getByRole("button", { name: "Add as a new player" }),
    ).toBeDisabled();
    await waitFor(() => expect(lookUpPlayers).toHaveBeenCalledTimes(1));
    expect(vi.mocked(lookUpPlayers).mock.calls[0]![0]).toBe("Ravi Kumar");

    answer(found([]));
    expect(
      await row.findByText("Nobody on OpenScorer matches “Ravi Kumar”."),
    ).toBeInTheDocument();
    expect(
      row.getByRole("button", { name: "Add as a new player" }),
    ).toBeEnabled();
  });

  it("adds a new player when nobody of that name is found", async () => {
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText("Nobody on OpenScorer matches “Ravi Kumar”.");
    const asNew = row.getByRole("button", { name: "Add as a new player" });
    // The likelier decision is the filled-in one.
    expect(asNew.className).toContain("bg-primary-soft");
    expect(
      row.getByRole("button", { name: "This is an existing player" }).className,
    ).not.toContain("bg-primary-soft");

    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      listed([ASHA, { ...RAVI, status: "approved", player_id: "new-1" }]),
    );
    fireEvent.click(asNew);
    await waitFor(() =>
      expect(approveAuctionRegistration).toHaveBeenCalledWith(T, "r1", {
        create: true,
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ravi Kumar added to the player list",
      ),
    );
    // The list is read again: Ravi is decided now.
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Review Ravi Kumar" }),
      ).toBeNull(),
    );
    expect(getAuctionRegistrations).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Ravi Kumar").closest("li")).toHaveTextContent(
      "Added",
    );
  });

  it("leads with the existing player and asks twice before adding a second of that name", async () => {
    vi.mocked(lookUpPlayers).mockResolvedValue(found([SAME_NAME]));
    renderPanel();
    const row = await review("Ravi Kumar");
    expect(
      await row.findByText(
        /Ravi Kumar is already on OpenScorer \(@ravi · 12 matches\)/,
      ),
    ).toBeInTheDocument();
    expect(
      row.getByRole("button", { name: "This is an existing player" }).className,
    ).toContain("bg-primary-soft");
    const asNew = row.getByRole("button", { name: "Add as a new player" });
    expect(asNew.className).not.toContain("bg-primary-soft");

    // The first tap asks, in the app's same-name words.
    fireEvent.click(asNew);
    expect(await row.findByRole("alert")).toHaveTextContent(
      "Ravi Kumar is already on OpenScorer (@ravi · 12 matches). Add a second one only if this is a different person.",
    );
    expect(approveAuctionRegistration).not.toHaveBeenCalled();

    fireEvent.click(
      row.getByRole("button", { name: "Yes, add a second “Ravi Kumar”" }),
    );
    await waitFor(() =>
      expect(approveAuctionRegistration).toHaveBeenCalledWith(T, "r1", {
        create: true,
      }),
    );
  });

  it("asks twice for a spelling that sounds like someone found", async () => {
    vi.mocked(lookUpPlayers).mockResolvedValue(
      found([{ id: "u2", name: "Aasha Rao", matches: 3 }]),
    );
    renderPanel();
    const row = await review("Asha Rao");
    await row.findByText(/Aasha Rao is already on OpenScorer/);
    fireEvent.click(row.getByRole("button", { name: "Add as a new player" }));
    expect(await row.findByRole("alert")).toHaveTextContent(
      /Is this them\? Pick them instead/,
    );
    expect(approveAuctionRegistration).not.toHaveBeenCalled();
  });

  it("approves as an existing player picked in the search dialog", async () => {
    vi.mocked(lookUpPlayers).mockResolvedValue(
      found([SAME_NAME, { id: "u3", name: "Ravi Kumar Jr", matches: 0 }]),
    );
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText(/Ravi Kumar is already on OpenScorer/);
    fireEvent.click(
      row.getByRole("button", { name: "This is an existing player" }),
    );

    const dialog = within(
      await screen.findByRole("dialog", {
        name: "Which player is Ravi Kumar?",
      }),
    );
    // The registered name is typed in, and its search is not made twice.
    expect(
      dialog.getByRole("searchbox", { name: "Search players" }),
    ).toHaveValue("Ravi Kumar");
    const people = within(
      dialog.getByRole("group", { name: "Players on OpenScorer" }),
    );
    expect(people.getAllByRole("button")).toHaveLength(2);
    const same = people.getByRole("button", { name: /@ravi · 12 matches/ });
    expect(
      people.getByRole("button", { name: /Ravi Kumar Jr.*No matches yet/ }),
    ).toBeInTheDocument();
    expect(lookUpPlayers).toHaveBeenCalledTimes(1);

    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      listed([ASHA, { ...RAVI, status: "approved", player_id: "u1" }]),
    );
    fireEvent.click(same);
    await waitFor(() =>
      expect(approveAuctionRegistration).toHaveBeenCalledWith(T, "r1", {
        player_id: "u1",
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ravi Kumar added to the player list",
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(getAuctionRegistrations).toHaveBeenCalledTimes(2);
  });

  it("says when the player picked was in the list already", async () => {
    vi.mocked(lookUpPlayers).mockResolvedValue(found([SAME_NAME]));
    vi.mocked(approveAuctionRegistration).mockResolvedValue({
      data: { added: 0, skipped: [] },
      error: null,
    });
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText(/Ravi Kumar is already on OpenScorer/);
    fireEvent.click(
      row.getByRole("button", { name: "This is an existing player" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: /@ravi/ }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ravi Kumar was already in the player list",
      ),
    );
  });

  it("searches for another name in the dialog, and says when it is looking or could not look", async () => {
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText("Nobody on OpenScorer matches “Ravi Kumar”.");
    fireEvent.click(
      row.getByRole("button", { name: "This is an existing player" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByText("Nobody on OpenScorer matches “Ravi Kumar”."),
    ).toBeInTheDocument();

    let fail: (reason: Error) => void = () => {};
    vi.mocked(lookUpPlayers).mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    fireEvent.change(dialog.getByRole("searchbox"), {
      target: { value: "Rahul" },
    });
    expect(
      dialog.getByText("Looking for “Rahul” on OpenScorer"),
    ).toBeInTheDocument();
    await waitFor(() => expect(lookUpPlayers).toHaveBeenCalledTimes(2));
    expect(vi.mocked(lookUpPlayers).mock.calls[1]![0]).toBe("Rahul");

    fail(new Error("offline"));
    expect(
      await dialog.findByText(
        /Could not check whether “Rahul” is already on OpenScorer/,
      ),
    ).toBeInTheDocument();

    vi.mocked(lookUpPlayers).mockResolvedValue(
      found([{ id: "u7", name: "Rahul Sharma", matches: 40 }]),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Try again" }));
    fireEvent.click(
      await dialog.findByRole("button", { name: /Rahul Sharma/ }),
    );
    await waitFor(() =>
      expect(approveAuctionRegistration).toHaveBeenCalledWith(T, "r1", {
        player_id: "u7",
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Rahul Sharma added to the player list",
      ),
    );
  });

  it("says the search failed in the row too, and still lets a new player be a deliberate tap", async () => {
    vi.mocked(lookUpPlayers).mockRejectedValue(new Error("offline"));
    renderPanel();
    const row = await review("Ravi Kumar");
    expect(
      await row.findByText(
        /Could not check whether “Ravi Kumar” is already on OpenScorer/,
      ),
    ).toBeInTheDocument();
    expect(row.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    const asNew = row.getByRole("button", { name: "Add as a new player" });
    expect(asNew).toBeEnabled();
    // Not knowing who is there, neither decision is put forward.
    expect(asNew.className).not.toContain("bg-primary-soft");
    expect(
      row.getByRole("button", { name: "This is an existing player" }).className,
    ).not.toContain("bg-primary-soft");
  });

  it("rejects, once it is sure of it", async () => {
    renderPanel();
    const row = await review("Asha Rao");
    vi.mocked(getAuctionRegistrations).mockResolvedValue(
      listed([RAVI, { ...ASHA, status: "rejected", decided_by: "org" }]),
    );
    fireEvent.click(row.getByRole("button", { name: "Reject" }));
    const question = await screen.findByRole("dialog", {
      name: "Reject Asha Rao?",
    });
    expect(question).toHaveTextContent(
      "They are not told. They can send in their name again.",
    );
    fireEvent.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(rejectAuctionRegistration).not.toHaveBeenCalled();

    await reject(row);
    await waitFor(() =>
      expect(rejectAuctionRegistration).toHaveBeenCalledWith(T, "r2"),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Asha Rao: registration rejected",
      ),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Review Asha Rao" }),
      ).toBeNull(),
    );
    expect(screen.getByText("Asha Rao").closest("li")).toHaveTextContent(
      "Rejected",
    );
    expect(approveAuctionRegistration).not.toHaveBeenCalled();
  });

  it("shows a refusal as it comes and keeps the registration waiting", async () => {
    vi.mocked(approveAuctionRegistration).mockResolvedValue(
      refused("The pool holds up to 400 players"),
    );
    renderPanel();
    const row = await review("Ravi Kumar");
    await row.findByText("Nobody on OpenScorer matches “Ravi Kumar”.");
    fireEvent.click(row.getByRole("button", { name: "Add as a new player" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "The pool holds up to 400 players",
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        row.getByRole("button", { name: "Add as a new player" }),
      ).toBeEnabled(),
    );
  });

  it.each([
    [
      "another organiser was first",
      { status: "approved", player_id: "u5", decided_by: "other" },
      "info",
      "Another organiser added Ravi Kumar",
    ],
    [
      "their own tap before went through and its answer was lost",
      { status: "approved", player_id: "r1", decided_by: "org" },
      "success",
      "Ravi Kumar is in the player list",
    ],
  ] as const)(
    "takes them off the list when %s",
    async (_, decided, tone, said) => {
      vi.mocked(approveAuctionRegistration).mockResolvedValue(
        refused("This registration was already decided"),
      );
      renderPanel();
      const row = await review("Ravi Kumar");
      await row.findByText("Nobody on OpenScorer matches “Ravi Kumar”.");
      vi.mocked(getAuctionRegistrations).mockResolvedValue(
        listed([ASHA, { ...RAVI, ...decided }]),
      );
      fireEvent.click(row.getByRole("button", { name: "Add as a new player" }));
      await waitFor(() => expect(toast[tone]).toHaveBeenCalledWith(said));
      expect(toast.error).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("button", { name: /(Review|Close) Ravi Kumar/ }),
      ).toBeNull();
      expect(screen.getByText("Ravi Kumar").closest("li")).toHaveTextContent(
        "Added",
      );
    },
  );

  it("says the server could not be reached when a decision gets no answer", async () => {
    vi.mocked(rejectAuctionRegistration).mockRejectedValue(new Error("gone"));
    renderPanel();
    const row = await review("Ravi Kumar");
    await reject(row);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(NETWORK_ERROR_MESSAGE),
    );
    expect(
      await screen.findByRole("button", { name: "Close Ravi Kumar" }),
    ).toBeInTheDocument();
  });

  it("offers no decision once the auction has finished", async () => {
    const view = renderPanel();
    await review("Ravi Kumar");
    view.rerender(
      <RegistrationsPanel
        tournamentId={T}
        tournamentName="Sunday League"
        open
        canChange={false}
      />,
    );
    expect(screen.getByText("Ravi Kumar")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Decide on/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Review|Close/ })).toBeNull();
  });

  it("holds the other rows while one decision is on its way", async () => {
    let finish: (value: { data: true; error: null }) => void = () => {};
    vi.mocked(rejectAuctionRegistration).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderPanel();
    const ravi = await review("Ravi Kumar");
    const asha = await review("Asha Rao");
    await reject(ravi);
    await waitFor(() =>
      expect(asha.getByRole("button", { name: "Reject" })).toBeDisabled(),
    );
    expect(ravi.getByRole("button", { name: "Reject" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    finish({ data: true, error: null });
    await waitFor(() =>
      expect(asha.getByRole("button", { name: "Reject" })).toBeEnabled(),
    );
  });
});

describe("the registration link", () => {
  const link = `${window.location.origin}/tournaments/${T}/auction/register`;
  const message = () =>
    screen.getByLabelText("Message to share") as HTMLTextAreaElement;

  it("shares a message with the link and the tournament's name", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderPanel({ open: true });
    await screen.findByText("Ravi Kumar");
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(message().value).toContain(link);
    expect(message().value).toContain("Sunday League");
    expect(message()).toHaveAttribute("readonly");

    expect(
      screen.getByRole("link", { name: "Share on WhatsApp" }),
    ).toHaveAttribute(
      "href",
      `https://wa.me/?text=${encodeURIComponent(message().value)}`,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await screen.findByRole("button", { name: "Link copied" });
    expect(writeText).toHaveBeenCalledWith(link);
  });

  it("says when the link could not be copied", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    renderPanel({ open: true });
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(await screen.findByText(/Copy failed/)).toBeInTheDocument();
  });

  it("reads nothing while the link is closed, until asked", async () => {
    renderPanel({ open: false });
    expect(
      await screen.findByRole("button", { name: "Open registration" }),
    ).toBeInTheDocument();
    // Not every visit to the tab pays for the list.
    expect(getAuctionRegistrations).not.toHaveBeenCalled();
    expect(screen.queryByText("Ravi Kumar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show registrations" }));
    expect(await screen.findByText("Ravi Kumar")).toBeInTheDocument();
    expect(getAuctionRegistrations).toHaveBeenCalledTimes(1);
  });

  it("keeps the names that came in on show when the link is closed", async () => {
    const view = renderPanel({ open: true });
    await screen.findByText("Ravi Kumar");
    view.rerender(
      <RegistrationsPanel
        tournamentId={T}
        tournamentName="Sunday League"
        open={false}
        canChange
      />,
    );
    // Still to be decided, and shown once: no second way in beside them.
    expect(screen.getByText("Ravi Kumar")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Show registrations" }),
    ).toBeNull();
  });

  it("opens and closes registration", async () => {
    renderPanel({ open: false });
    fireEvent.click(
      await screen.findByRole("button", { name: "Show registrations" }),
    );
    await screen.findByText("Ravi Kumar");
    expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(screen.queryByLabelText("Message to share")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open registration" }));
    await waitFor(() =>
      expect(setAuctionRegistrationOpen).toHaveBeenCalledWith(T, true),
    );
    expect(
      await screen.findByLabelText("Message to share"),
    ).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Registration is open");

    fireEvent.click(screen.getByRole("button", { name: "Close registration" }));
    await waitFor(() =>
      expect(setAuctionRegistrationOpen).toHaveBeenCalledWith(T, false),
    );
    await waitFor(() =>
      expect(screen.queryByLabelText("Message to share")).toBeNull(),
    );
    expect(toast.success).toHaveBeenCalledWith("Registration is closed");
  });

  it("follows the auction when it is opened or closed elsewhere", async () => {
    const view = renderPanel({ open: false });
    await screen.findByRole("button", { name: "Open registration" });
    view.rerender(
      <RegistrationsPanel
        tournamentId={T}
        tournamentName="Sunday League"
        open
        canChange
      />,
    );
    expect(screen.getByLabelText("Message to share")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close registration" }),
    ).toBeInTheDocument();
  });

  it("keeps the link as it was when the change is refused", async () => {
    vi.mocked(setAuctionRegistrationOpen).mockResolvedValue(
      refused("Only the tournament's organisers can change the auction"),
    );
    renderPanel({ open: false });
    fireEvent.click(
      await screen.findByRole("button", { name: "Open registration" }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Only the tournament's organisers can change the auction",
      ),
    );
    expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(screen.queryByLabelText("Message to share")).toBeNull();
  });

  it("cannot be opened once the auction has finished, and says why", async () => {
    renderPanel({ open: true, canChange: false });
    await screen.findByText("Ravi Kumar");
    const button = screen.getByRole("button", { name: "Open registration" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      "The auction has finished. Nobody can send in a name or be added now.",
    );
    expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(screen.queryByLabelText("Message to share")).toBeNull();
    fireEvent.click(button);
    expect(setAuctionRegistrationOpen).not.toHaveBeenCalled();
  });
});
