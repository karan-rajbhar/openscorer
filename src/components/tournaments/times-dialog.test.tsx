import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { rescheduleMatches } from "~/app/matches/reschedule";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import type { PlannedMatch } from "~/lib/timetable-moves";
import { TimesDialog } from "./times-dialog";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/app/matches/reschedule", () => ({ rescheduleMatches: vi.fn() }));

const iso = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const match = (id: string, scheduled_at: string, more: Partial<PlannedMatch> = {}): PlannedMatch => ({
  id, scheduled_at, status: "scheduled", venue: "Mill Lane", title: `Team ${id[0]} vs Team ${id[1]}`, stage: null, round: null,
  team1_id: id[0]!, team2_id: id[1]!, team1: { name: `Team ${id[0]}` }, team2: { name: `Team ${id[1]}` }, ...more,
});
/** What is left of a morning on which four teams play, a match every 45 minutes. */
const LEFT = [match("CD", iso(26, 10, 45)), match("AC", iso(26, 11, 30)), match("BD", iso(26, 12, 15)), match("AD", iso(26, 13)), match("BC", iso(26, 13, 45))];

const dialog = (matches: PlannedMatch[], organiser = true) => <TimesDialog tournament={{ id: "t1", name: "Mill Cup" }} matches={matches} cup={{ start: "2026-12-26", end: "2026-12-26", overs: 5, made: matches }} organiser={organiser} />;
function open(matches = LEFT, organiser = true) {
  const page = render(dialog(matches, organiser));
  fireEvent.click(screen.getByRole("button", { name: organiser ? "Times" : "Send the times" }));
  return page;
}
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
/** The matches that will be moved, as they stand in the list. */
const chosen = () => within(screen.getByRole("dialog")).getAllByRole("button", { pressed: true }).map((row) => row.textContent).filter((text) => text?.includes(" v "));

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 26, 11, 5) });
  Element.prototype.scrollIntoView ??= vi.fn();
  Element.prototype.hasPointerCapture ??= vi.fn(() => false);
  vi.mocked(rescheduleMatches).mockResolvedValue({ moved: 5, error: null });
});
afterEach(() => void vi.useRealTimers());

describe("Later", () => {
  it("moves the rest of the day, after a look at what it does", async () => {
    open();
    expect(screen.getByRole("button", { name: "Choose by how much" })).toBeDisabled();
    choose("30 minutes");
    expect(chosen()[0]).toBe("Team C v Team D11:15, was 10:45");
    const key = screen.getByRole("button", { name: "Move 5 matches 30 minutes later" });
    fireEvent.click(key);
    fireEvent.click(key);
    await waitFor(() => expect(toast.success).toHaveBeenCalledExactlyOnceWith("5 matches moved"));
    expect(rescheduleMatches).toHaveBeenCalledExactlyOnceWith("t1", [
      { id: "CD", at: iso(26, 11, 15) }, { id: "AC", at: iso(26, 12) }, { id: "BD", at: iso(26, 12, 45) }, { id: "AD", at: iso(26, 13, 30) }, { id: "BC", at: iso(26, 14, 15) },
    ]);
    expect(refresh).toHaveBeenCalled();
    // Next the captains are told.
    expect(await screen.findByLabelText("For the group")).toBeInTheDocument();
  });

  it("moves only from one match on, by another number and earlier too", async () => {
    open();
    tap(/^Team A v Team D/);
    choose("Earlier");
    choose("Other");
    expect(screen.getByRole("button", { name: "Choose by how much" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "20 min" } });
    expect(chosen()).toEqual(["Team A v Team D12:40, was 13:00", "Team B v Team C13:25, was 13:45"]);
    tap("Move 2 matches 20 minutes earlier");
    await waitFor(() => expect(rescheduleMatches).toHaveBeenCalledWith("t1", [{ id: "AD", at: iso(26, 12, 40) }, { id: "BC", at: iso(26, 13, 25) }]));
  });

  it("asks for the day only where there is more than one", async () => {
    open([...LEFT, match("AB", iso(27, 10))]);
    fireEvent.click(screen.getByLabelText("Day"));
    fireEvent.click(await screen.findByRole("option", { name: "Sun 27 Dec" }));
    choose("1 hour");
    tap("Move 1 match 1 hour later");
    await waitFor(() => expect(rescheduleMatches).toHaveBeenCalledWith("t1", [{ id: "AB", at: iso(27, 11) }]));
  });

  it("says why it did not go, and keeps what was chosen", async () => {
    open();
    choose("15 minutes");
    vi.mocked(rescheduleMatches).mockRejectedValueOnce(new Error("offline"));
    tap("Move 5 matches 15 minutes later");
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    await waitFor(() => expect(screen.getByRole("button", { name: "Move 5 matches 15 minutes later" })).toBeEnabled());
    // Some of them went: the page shows which.
    vi.mocked(rescheduleMatches).mockResolvedValueOnce({ moved: 2, error: "Not all of them were moved. Please try again" });
    tap("Move 5 matches 15 minutes later");
    expect(await screen.findByText("Not all of them were moved. Please try again")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "15 minutes" })).toBeChecked();
  });
});

describe("sent again after only some of them went", () => {
  /** The page has the first of them at another time by then; all that were sent, each time. */
  const twice = async (key: string, after: PlannedMatch[], again = key) => {
    vi.mocked(rescheduleMatches).mockResolvedValueOnce({ moved: 1, error: "Not all of them were moved. Please try again" });
    tap(key);
    await screen.findByRole("alert");
    page.rerender(dialog([{ ...after[0]!, scheduled_at: iso(26, 11, 15) }, ...after.slice(1)]));
    tap(again);
    await waitFor(() => expect(rescheduleMatches).toHaveBeenCalledTimes(2));
    return vi.mocked(rescheduleMatches).mock.calls.map(([, moves]) => moves);
  };
  let page: ReturnType<typeof open>;
  beforeEach(() => void (page = open()));

  it("moves nothing twice, and not what has begun", async () => {
    choose("30 minutes");
    const [first, second] = await twice("Move 5 matches 30 minutes later", LEFT.slice(0, 4), "Move 4 matches 30 minutes later");
    expect(second).toEqual(first!.slice(0, 4));
  });

  it("plans the same again", async () => {
    tap("Plan again");
    choose("2");
    const [first, second] = await twice("Move 5 matches", [LEFT[4]!, ...LEFT.slice(0, 4)]);
    expect(second).toEqual(first);
  });
});

describe("Plan again", () => {
  it("asks what is asked for new matches, with the timetable there is filled in", async () => {
    open();
    tap("Plan again");
    expect([screen.getByLabelText("First match day"), screen.getByLabelText("Start time")].map((field) => (field as HTMLInputElement).value)).toEqual(["2026-12-26", "11:15"]);
    expect(screen.getByRole("radio", { name: "45 min" })).toBeChecked();
    choose("2");
    expect(screen.getByText("Sat 26 Dec: 5 matches, 11:15 to 13:30")).toBeInTheDocument();
    tap("Move 5 matches");
    await waitFor(() => expect(rescheduleMatches).toHaveBeenCalledOnce());
    const moves = vi.mocked(rescheduleMatches).mock.calls[0]![1];
    expect(moves.map((m) => m.id).sort()).toEqual(["AC", "AD", "BC", "BD", "CD"]);
    expect(moves.every((m) => m.pitch === 1 || m.pitch === 2)).toBe(true);
  });

  it("says what is missing", () => {
    open();
    tap("Plan again");
    choose("Other");
    tap("Move 5 matches");
    expect(screen.getByRole("alert")).toHaveTextContent("Type 5 to 600 minutes");
    expect(rescheduleMatches).not.toHaveBeenCalled();
  });
});

describe("Send", () => {
  const text = () => (screen.getByLabelText("For the group") as HTMLTextAreaElement).value;
  const LINK = `${window.location.origin}/tournaments/t1?tab=fixtures`;

  it("has the times as a message, for everybody", () => {
    open([LEFT[0]!, match("AC", iso(26, 10, 45), { venue: "Mill Lane, pitch 2" })], false);
    expect(text()).toBe(`Mill Cup\nMill Lane\n\nSat 26 Dec\n10:45 Team C v Team D\n10:45 Team A v Team C (pitch 2)\n\n${LINK}`);
    expect(screen.getByRole("link", { name: "Share on WhatsApp" })).toHaveAttribute("href", `https://wa.me/?text=${encodeURIComponent(text())}`);
    expect(screen.queryByRole("button", { name: "Later" })).toBeNull();
  });

  it("begins with the next day where there are many", async () => {
    open([...LEFT, ...[27, 28, 29].map((day) => match("AB", iso(day, 10)))]);
    tap("Send");
    expect(text()).toContain("Sat 26 Dec");
    expect(text()).not.toContain("Sun 27 Dec");
    fireEvent.click(screen.getByLabelText("Day"));
    fireEvent.click(await screen.findByRole("option", { name: "All days" }));
    expect(text()).toContain("Tue 29 Dec\n10:00 Team A v Team B");
  });
});

it("begins anew each time it opens", async () => {
  open();
  choose("30 minutes");
  tap("Cancel");
  await act(async () => tap("Times"));
  expect(screen.getByRole("radio", { name: "30 minutes" })).not.toBeChecked();
});
