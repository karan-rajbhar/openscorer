import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import {
  createNextRound,
  previewNextRound,
  putThrough,
  type NextRoundPreview,
  type UndecidedMatch,
} from "~/app/tournaments/bracket-actions";
import { isBracketFormat } from "~/app/tournaments/rules";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { NextRoundDialog } from "./next-round-dialog";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/app/tournaments/bracket-actions", () => ({
  previewNextRound: vi.fn(),
  createNextRound: vi.fn(),
  putThrough: vi.fn(),
}));

const knockoutPreview = {
  kind: "knockout" as const,
  label: "Semi-final",
  matches: [
    { label: "Semi-final 1", home: "Strikers", away: "Titans", teams: ["t1", "t4"] as [string, string], round: 1 },
    { label: "Semi-final 2", home: "Warriors", away: "Thunder", teams: ["t2", "t3"] as [string, string], round: 1 },
  ],
  byes: [],
  undecided: [],
  message: null,
  needsGroupCount: false,
  needsQualifiers: false,
  qualifiersPerGroup: 2,
  teamCount: 4,
};

/** A cup on one Saturday, six overs a side, in which nothing is played yet. */
const cup = { start: "2099-12-26", end: "2099-12-26", overs: 6, made: [] };

/** The next round cannot be read: the server refuses, or there is no network. */
const UNREAD = "Could not work out the next round";
const unread = (how: string) =>
  how === "is refused"
    ? vi.mocked(previewNextRound).mockResolvedValueOnce({ data: null, error: UNREAD })
    : vi.mocked(previewNextRound).mockRejectedValueOnce(new Error("offline"));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("isBracketFormat", () => {
  it("is for knockout and mixed tournaments", () => {
    expect(isBracketFormat("knockout")).toBe(true);
    expect(isBracketFormat("mixed")).toBe(true);
    expect(isBracketFormat("league")).toBe(false);
  });
});

describe("NextRoundDialog", () => {
  it("previews the round and creates it", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({ data: knockoutPreview, error: null });
    vi.mocked(createNextRound).mockResolvedValue({
      data: { count: 2, label: "Semi-final" },
      error: null,
    });
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    const pairing = await screen.findByText("Strikers vs Titans");
    // Two long names take another line on a phone and are never cut.
    expect(pairing).toHaveClass("wrap-anywhere");
    expect(pairing).not.toHaveClass("truncate");
    // The start date at 10:00 local time is offered; the organiser moves it.
    expect(screen.getByLabelText("First match day")).toHaveValue("2099-12-26");
    expect(screen.getByLabelText("Start time")).toHaveValue("10:00");
    fireEvent.change(screen.getByLabelText("Start time"), {
      target: { value: "14:30" },
    });
    // One after the other, and nobody is asked how many a day.
    expect(screen.getByText("Sat 26 Dec 2099: 2 matches, 14:30 to 16:30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Every day" }));
    expect(screen.queryByLabelText("Matches a day")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "One day" }));
    fireEvent.click(screen.getByRole("button", { name: "Create 2 matches" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Semi-final: 2 matches created"),
    );
    expect(createNextRound).toHaveBeenCalledWith(
      "r1",
      { groupCount: 2, qualifiersPerGroup: 2 },
      new Date("2099-12-26T14:30").toISOString(),
      { every: "once", minutes: 60, pitches: 1 },
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("says so when the round did not get through, and can send it again", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({ data: knockoutPreview, error: null });
    vi.mocked(createNextRound).mockRejectedValue(new Error("offline"));
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    fireEvent.click(await screen.findByRole("button", { name: "Create 2 matches" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith(NETWORK_ERROR_MESSAGE));
    expect(await screen.findByRole("button", { name: "Create 2 matches" })).toBeEnabled();
  });

  it("goes on the same day when the round before was played on it, and asks nothing more of a final", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({ data: { ...knockoutPreview, label: "Final", matches: knockoutPreview.matches.slice(0, 1) }, error: null });
    const made = ["10:00", "11:00"].map((time) => ({ scheduled_at: new Date(`2099-12-26T${time}`).toISOString() }));
    render(<NextRoundDialog tournamentId="r1" cup={{ ...cup, made }} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByLabelText("Start time")).toHaveValue("12:00");
    expect(screen.getByLabelText("First match day")).toHaveValue("2099-12-26");
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("says why nothing can be created yet", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({
      data: {
        ...knockoutPreview,
        kind: "waiting",
        label: null,
        matches: [],
        message: "1 match of the current round still to finish.",
      },
      error: null,
    });
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(
      await screen.findByText("1 match of the current round still to finish."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
  });

  it("says what was deleted, and makes it again", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({
      data: { ...knockoutPreview, matches: knockoutPreview.matches.slice(1), message: "Semi-final 2 was deleted" },
      error: null,
    });
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByText("Semi-final 2 was deleted")).toBeInTheDocument();
    expect(screen.getByText("Warriors vs Thunder")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create 1 match" })).toBeEnabled();
  });

  describe("after a match that nobody won", () => {
    const wet: UndecidedMatch = {
      id: "m2",
      label: "Semi-final 2",
      ended: "Abandoned",
      final: false,
      teams: [
        { id: "t2", name: "Warriors", short_name: null, logo_url: null },
        { id: "t3", name: "Thunder", short_name: null, logo_url: null },
      ],
      chosen: [],
    };
    const asked = (match: Partial<UndecidedMatch>, more: Partial<NextRoundPreview> = {}) =>
      vi.mocked(previewNextRound).mockResolvedValueOnce({
        data: { ...knockoutPreview, kind: "undecided", label: null, matches: [], message: "1 match has no winner yet.", undecided: [{ ...wet, ...match }], ...more },
        error: null,
      });
    const openIt = () => {
      render(<NextRoundDialog tournamentId="r1" cup={cup} />);
      fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    };
    const final = (away: string): Partial<NextRoundPreview> => ({ kind: "knockout", label: "Final", message: null, matches: [{ label: "Final", home: "Strikers", away, teams: ["t1", away], round: 2 }] });
    const side = (name: string) => screen.findByRole("button", { name });
    const expectChosen = async (name: string, yes = true) => expect(await side(name)).toHaveAttribute("aria-pressed", String(yes));

    it("asks who goes through, and goes on to the next round", async () => {
      asked({});
      let answer = (_: { error: string | null }) => {};
      vi.mocked(putThrough).mockReturnValue(new Promise((done) => { answer = done; }));
      openIt();
      expect(await screen.findByText("Semi-final 2 · Abandoned")).toBeInTheDocument();
      expect(screen.getByRole("group", { name: /Who goes through\?$/ })).toBeInTheDocument();
      expect(screen.queryByText(/no winner yet/)).toBeNull();
      expect(screen.getByRole("link", { name: "Open the match" })).toHaveAttribute("href", "/matches/m2");
      expect(screen.queryByRole("button", { name: "They share it" })).toBeNull();
      expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();

      fireEvent.click(await side("Thunder"));
      // On its way: it shows, and another tap sends nothing.
      await expectChosen("Thunder");
      fireEvent.click(await side("Warriors"));
      expect(putThrough).toHaveBeenCalledExactlyOnceWith("r1", "m2", ["t3"]);
      await expectChosen("Thunder");

      asked({ chosen: ["t3"] }, final("Thunder"));
      answer({ error: null });
      expect(await screen.findByText("Strikers vs Thunder")).toBeInTheDocument();
      await expectChosen("Thunder");
      expect(await screen.findByRole("button", { name: "Create 1 match" })).toBeEnabled();
      expect(screen.queryByRole("link", { name: "Open the match" })).toBeNull();
      expect(refresh).toHaveBeenCalled();
      // The same again changes nothing.
      fireEvent.click(await side("Thunder"));
      expect(putThrough).toHaveBeenCalledOnce();
    });

    it("says why it could not be saved, and keeps the question", async () => {
      asked({});
      vi.mocked(putThrough).mockRejectedValueOnce(new Error("offline"));
      openIt();
      fireEvent.click(await side("Warriors"));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(NETWORK_ERROR_MESSAGE));
      await waitFor(() => expectChosen("Warriors", false));
      // Offline the page behind cannot be read again.
      expect(refresh).not.toHaveBeenCalled();

      const made = "The final is made with Thunder. Delete it first.";
      vi.mocked(putThrough).mockResolvedValueOnce({ error: made });
      asked({}, { kind: "waiting", message: "1 match of the current round still to finish.", undecided: [] });
      fireEvent.click(await side("Warriors"));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(made));
      expect(await screen.findByText("1 match of the current round still to finish.")).toBeInTheDocument();
    });

    it("asks who gets the cup, which two can share", async () => {
      asked({ label: "Final", final: true });
      vi.mocked(putThrough).mockResolvedValue({ error: null });
      openIt();
      expect(await screen.findByRole("group", { name: /Who gets the cup\?$/ })).toBeInTheDocument();
      asked({ label: "Final", final: true, chosen: ["t2", "t3"] }, { kind: "complete", message: "Warriors and Thunder share the cup." });
      fireEvent.click(await side("They share it"));
      expect(await screen.findByText("Warriors and Thunder share the cup.")).toBeInTheDocument();
      expect(putThrough).toHaveBeenCalledWith("r1", "m2", ["t2", "t3"]);
      await expectChosen("They share it");
      // It is saved, and nothing is left to create.
      expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    });

    it("is not answered by the keys that scroll", async () => {
      const user = userEvent.setup();
      vi.mocked(putThrough).mockResolvedValue({ error: null });
      asked({ chosen: ["t2"] }, final("Warriors"));
      openIt();
      (await side("Warriors")).focus();
      await user.keyboard("{ArrowDown}{ArrowRight}{ArrowUp}");
      expect(putThrough).not.toHaveBeenCalled();
      await user.keyboard("{Escape}");

      // Opened again it does not begin on a side: Space would choose it.
      asked({ chosen: ["t3"] }, final("Thunder"));
      await user.click(screen.getByRole("button", { name: "Create next round" }));
      await side("Warriors");
      await user.keyboard("{ArrowDown} ");
      expect(putThrough).not.toHaveBeenCalled();

      asked({ chosen: ["t3"] }, final("Thunder"));
      await user.click(screen.getByRole("button", { name: "Create next round" }));
      (await side("Warriors")).focus();
      asked({ chosen: ["t2"] }, final("Warriors"));
      await user.keyboard("{Enter}");
      expect(putThrough).toHaveBeenCalledExactlyOnceWith("r1", "m2", ["t2"]);
      expect(await screen.findByText("Strikers vs Warriors")).toBeInTheDocument();
      expect(await side("Warriors")).toHaveFocus();
    });

    it.each(["is refused", "fails"])("keeps a saved answer and drops the old round when the read after it %s", async (how) => {
      vi.mocked(putThrough).mockResolvedValue({ error: null });
      asked({ chosen: ["t2"] }, final("Warriors"));
      openIt();
      expect(await screen.findByText("Strikers vs Warriors")).toBeInTheDocument();
      unread(how);
      fireEvent.click(await side("Thunder"));
      await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith(UNREAD));
      await waitFor(() => expect(screen.getByRole("group")).not.toHaveAttribute("aria-busy"));
      await expectChosen("Thunder");
      expect(refresh).toHaveBeenCalled();
      expect(screen.queryByText("Strikers vs Warriors")).toBeNull();
      expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    });

    it("has the other question wait for the answer on its way", async () => {
      const first: UndecidedMatch = {
        ...wet,
        id: "m1",
        label: "Semi-final 1",
        teams: [
          { id: "t1", name: "Strikers", short_name: null, logo_url: null },
          { id: "t4", name: "Titans", short_name: null, logo_url: null },
        ],
      };
      let answer = (_: { error: string | null }) => {};
      vi.mocked(putThrough).mockReturnValue(new Promise((done) => { answer = done; }));
      asked({}, { undecided: [first, wet] });
      openIt();
      fireEvent.click(await side("Titans"));
      expect(await side("Thunder")).toBeDisabled();
      // Switched off as well it would lose the focus.
      expect(await side("Titans")).toBeEnabled();
      asked({}, { undecided: [{ ...first, chosen: ["t4"] }, wet] });
      answer({ error: null });
      await waitFor(async () => expect(await side("Thunder")).toBeEnabled());
      await expectChosen("Titans");
    });
  });

  it("says so when it cannot be read, and offers no round", async () => {
    unread("fails");
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith(UNREAD));
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
  });

  it.each(["is refused", "fails"])("drops the old round when the read for another number of groups %s", async (how) => {
    Element.prototype.scrollIntoView ??= vi.fn();
    Element.prototype.hasPointerCapture ??= vi.fn(() => false);
    vi.mocked(previewNextRound).mockResolvedValueOnce({
      data: { ...knockoutPreview, kind: "groups", label: "Group stage", needsGroupCount: true, teamCount: 8 },
      error: null,
    });
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    fireEvent.click(await screen.findByLabelText("Groups"));
    unread(how);
    fireEvent.click(await screen.findByRole("option", { name: "3 groups" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith(UNREAD));
    await waitFor(() => expect(screen.queryByText("Strikers vs Titans")).toBeNull());
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    // The number can still be changed.
    expect(screen.getByLabelText("Groups")).toHaveTextContent("3 groups");
  });

  it("asks how many groups for a mixed tournament", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({
      data: {
        ...knockoutPreview,
        kind: "groups",
        label: "Group stage",
        needsGroupCount: true,
        teamCount: 8,
      },
      error: null,
    });
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByLabelText("Groups")).toBeInTheDocument();
  });

  it("has as many go through as the server plans with, until another number is chosen", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({
      data: { ...knockoutPreview, needsQualifiers: true, qualifiersPerGroup: 1, matches: knockoutPreview.matches.slice(0, 1), label: "Final" },
      error: null,
    });
    vi.mocked(createNextRound).mockResolvedValue({ data: { count: 1, label: "Final" }, error: null });
    render(<NextRoundDialog tournamentId="r1" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByLabelText("Teams through from each group")).toHaveTextContent("1");
    expect(previewNextRound).toHaveBeenCalledWith("r1", { groupCount: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Create 1 match" }));
    await waitFor(() => expect(createNextRound).toHaveBeenCalledWith("r1", { groupCount: 2, qualifiersPerGroup: 1 }, expect.any(String), { every: "once", minutes: 60, pitches: 1 }));
  });

  it("asks after a league who plays on, in whole sentences", async () => {
    Element.prototype.scrollIntoView ??= vi.fn();
    Element.prototype.hasPointerCapture ??= vi.fn(() => false);
    const toCome = "3 matches are still to play, so the table can change.";
    vi.mocked(previewNextRound).mockResolvedValueOnce({
      data: { ...knockoutPreview, needsQualifiers: true, teamCount: 5, label: "Final", matches: [{ label: "Final", home: "Strikers", away: "Titans", teams: ["t1", "t4"], round: 1 }], message: toCome },
      error: null,
    });
    render(<NextRoundDialog tournamentId="r1" league title="Final or semi-finals" cup={cup} />);
    fireEvent.click(screen.getByRole("button", { name: "Final or semi-finals" }));
    expect(await screen.findByText("Strikers vs Titans")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Final or semi-finals" })).toBeInTheDocument();
    expect(screen.getByText(toCome)).toBeInTheDocument();
    // Its order is the table's, not the one the teams came in.
    expect(screen.queryByText(/order teams were confirmed/)).toBeNull();
    const who = screen.getByLabelText("Who plays on");
    expect(who).toHaveTextContent("The first two play the final");
    fireEvent.click(who);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual([
      "The first two play the final",
      "The second and third play for a place in the final",
      "The first four play semi-finals",
      "The first five go on",
    ]);
    vi.mocked(previewNextRound).mockResolvedValueOnce({ data: { ...knockoutPreview, needsQualifiers: true, teamCount: 5, qualifiersPerGroup: 4 }, error: null });
    fireEvent.click(screen.getByRole("option", { name: "The first four play semi-finals" }));
    expect(await screen.findByText("Warriors vs Thunder")).toBeInTheDocument();
    expect(previewNextRound).toHaveBeenLastCalledWith("r1", { groupCount: 2, qualifiersPerGroup: 4 });
    expect(screen.getByLabelText("Who plays on")).toHaveTextContent("The first four play semi-finals");
  });
});
