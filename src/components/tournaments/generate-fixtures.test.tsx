import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { generateTournamentFixtures } from "~/app/tournaments/actions";
import { leagueToPlan } from "~/lib/timetable-page";
import { missingFixtures } from "~/lib/tournament-scheduler";
import { GenerateFixturesButton } from "./tournament-admin-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/app/tournaments/actions", () => ({
  generateTournamentFixtures: vi.fn(),
  updateRegistrationStatus: vi.fn(),
}));
vi.mock("~/app/tournaments/bracket-actions", () => ({ markFinal: vi.fn() }));

/** Opened for a cup of four teams with six overs a side, on one Saturday. */
function open(cup: { end?: string | null; overs?: number } = {}) {
  render(
    <GenerateFixturesButton
      tournamentId="t1"
      toPlan={leagueToPlan(missingFixtures(["a", "b", "c", "d"], []))}
      cup={{ start: "2099-12-26", end: "2099-12-26", overs: 6, made: [], ...cup }}
      twice={false}
      some={false}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate fixtures" }));
}
const generate = () => fireEvent.click(screen.getByRole("button", { name: "Generate 6 matches" }));
const first = new Date("2099-12-26T10:00").toISOString();

beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollIntoView ??= vi.fn();
  Element.prototype.hasPointerCapture ??= vi.fn(() => false);
  vi.mocked(generateTournamentFixtures).mockResolvedValue({ success: true, count: 6 });
});

describe("GenerateFixturesButton", () => {
  it("makes a day that can be played for who changes nothing", async () => {
    open();
    expect(screen.getByLabelText("First match day")).toHaveValue("2099-12-26");
    expect(screen.getByLabelText("Start time")).toHaveValue("10:00");
    for (const name of ["One day", "60 min", "1"]) expect(screen.getByRole("radio", { name })).toBeChecked();
    expect(screen.getByText("Sat 26 Dec 2099: 6 matches, 10:00 to 16:00")).toBeInTheDocument();
    expect(screen.queryByLabelText("Matches a day")).toBeNull();
    generate();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Generated 6 matches"));
    expect(generateTournamentFixtures).toHaveBeenCalledExactlyOnceWith("t1", first, "day", { every: "once", minutes: 60, pitches: 1 });
  });

  it("has what comes out follow each answer", async () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Every week" }));
    fireEvent.click(screen.getByRole("radio", { name: "2" }));
    fireEvent.click(await screen.findByLabelText("Matches a day"));
    fireEvent.click(await screen.findByRole("option", { name: "3" }));
    expect(screen.getByText("Sat 26 Dec 2099: 3 matches, 10:00 to 12:00")).toBeInTheDocument();
    expect(screen.getByText("Sat 2 Jan 2100: 3 matches, 10:00 to 12:00")).toBeInTheDocument();
    generate();
    await waitFor(() => expect(generateTournamentFixtures).toHaveBeenCalledWith("t1", first, "day", { every: "week", minutes: 60, pitches: 2, perDay: 3, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
  });

  it("takes another number of minutes, and says when it is missing", async () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Other" }));
    generate();
    expect(await screen.findByRole("alert")).toHaveTextContent("Type 5 to 600 minutes");
    expect(generateTournamentFixtures).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "50" } });
    expect(screen.getByText("Sat 26 Dec 2099: 6 matches, 10:00 to 15:00")).toBeInTheDocument();
    generate();
    await waitFor(() => expect(generateTournamentFixtures).toHaveBeenCalledWith("t1", first, "day", { every: "once", minutes: 50, pitches: 1 }));
  });

  it("begins anew each time it opens", () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Every day" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate fixtures" }));
    expect(screen.getByRole("radio", { name: "One day" })).toBeChecked();
  });
});
