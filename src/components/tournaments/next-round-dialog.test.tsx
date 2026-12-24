import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { createNextRound, previewNextRound } from "~/app/tournaments/bracket-actions";
import { isBracketFormat } from "~/app/tournaments/rules";
import { NextRoundDialog, suggestedStart } from "./next-round-dialog";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/app/tournaments/bracket-actions", () => ({
  previewNextRound: vi.fn(),
  createNextRound: vi.fn(),
}));

const knockoutPreview = {
  kind: "knockout" as const,
  label: "Semi-final",
  matches: [
    { label: "Semi-final 1", home: "Strikers", away: "Titans" },
    { label: "Semi-final 2", home: "Warriors", away: "Thunder" },
  ],
  byes: [],
  undecided: [],
  message: null,
  needsGroupCount: false,
  needsQualifiers: false,
  qualifiersPerGroup: 2,
  teamCount: 4,
};

beforeEach(() => {
  vi.clearAllMocks();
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
    render(<NextRoundDialog tournamentId="r1" startDate="2099-12-10" />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByText("Strikers vs Titans")).toBeInTheDocument();
    // The start date at 10:00 local time is offered; the organiser moves it.
    expect(screen.getByLabelText("First match day")).toHaveValue("2099-12-10");
    expect(screen.getByLabelText("Start time")).toHaveValue("10:00");
    fireEvent.change(screen.getByLabelText("Start time"), {
      target: { value: "14:30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create 2 matches" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Semi-final: 2 matches created"),
    );
    expect(createNextRound).toHaveBeenCalledWith(
      "r1",
      { groupCount: 2, qualifiersPerGroup: 2 },
      new Date("2099-12-10T14:30").toISOString(),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("offers the day after the latest fixture, at its time", () => {
    const latest = new Date("2026-12-10T14:30").toISOString();
    expect(
      suggestedStart(latest, "2026-12-01", new Date("2026-12-10T18:00")),
    ).toEqual({ day: "2026-12-11", time: "14:30" });
    // Long over: not a day that has passed.
    expect(
      suggestedStart(latest, "2026-12-01", new Date("2026-12-22T14:00")),
    ).toEqual({ day: "2026-12-23", time: "14:30" });
    expect(suggestedStart(null, null, new Date("2026-12-31T09:00"))).toEqual({
      day: "2027-01-01",
      time: "10:00",
    });
    // A start date that has passed is not offered.
    const now = new Date("2026-12-22T14:00");
    expect(suggestedStart(null, "2026-12-01", now).day).toBe("2026-12-23");
    expect(suggestedStart(null, "2026-12-28", now).day).toBe("2026-12-28");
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
    render(<NextRoundDialog tournamentId="r1" />);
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
    render(<NextRoundDialog tournamentId="r1" />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByText("Semi-final 2 was deleted")).toBeInTheDocument();
    expect(screen.getByText("Warriors vs Thunder")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create 1 match" })).toBeEnabled();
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
    render(<NextRoundDialog tournamentId="r1" />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByLabelText("Groups")).toBeInTheDocument();
  });

  it("has as many go through as the server plans with, until another number is chosen", async () => {
    vi.mocked(previewNextRound).mockResolvedValue({
      data: { ...knockoutPreview, needsQualifiers: true, qualifiersPerGroup: 1, matches: knockoutPreview.matches.slice(0, 1), label: "Final" },
      error: null,
    });
    vi.mocked(createNextRound).mockResolvedValue({ data: { count: 1, label: "Final" }, error: null });
    render(<NextRoundDialog tournamentId="r1" startDate="2099-12-10" />);
    fireEvent.click(screen.getByRole("button", { name: "Create next round" }));
    expect(await screen.findByLabelText("Teams through from each group")).toHaveTextContent("1");
    expect(previewNextRound).toHaveBeenCalledWith("r1", { groupCount: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Create 1 match" }));
    await waitFor(() => expect(createNextRound).toHaveBeenCalledWith("r1", { groupCount: 2, qualifiersPerGroup: 1 }, expect.any(String)));
  });
});
