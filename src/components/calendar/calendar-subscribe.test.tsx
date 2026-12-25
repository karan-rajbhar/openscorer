import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { CalendarSubscribe, calendarLinks } from "./calendar-subscribe";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("calendarLinks", () => {
  it("builds the https, webcal and Google Calendar addresses", () => {
    expect(calendarLinks("https://openscorer.example", "team", "t1")).toEqual({
      https: "https://openscorer.example/api/calendar/team/t1.ics",
      webcal: "webcal://openscorer.example/api/calendar/team/t1.ics",
      google:
        "https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Fopenscorer.example%2Fapi%2Fcalendar%2Fteam%2Ft1.ics",
    });
  });
});

describe("CalendarSubscribe", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Google's app opens with either address and adds nothing: only a computer takes them.
  it("offers an Android phone nothing its calendar cannot follow, and says what to do", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
    );
    render(<CalendarSubscribe scope="team" id="t1" name="Riverside" />);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Add to calendar: Riverside fixtures" }), {
      button: 0,
      ctrlKey: false,
    });
    expect((await screen.findAllByRole("menuitem")).map((row) => row.textContent)).toEqual([
      "Copy calendar link",
      "Download .ics file",
    ]);
    expect(screen.getByRole("menu")).toHaveTextContent(
      "Add this link to Google Calendar on a computer, and it keeps the fixtures up to date. A single match is added from the ⋯ menu of its page.",
    );
    expect(screen.queryByText(/every few hours/)).toBeNull();
  });

  it("offers a subscription, Google Calendar, the link and a download", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CalendarSubscribe scope="tournament" id="r1" name="Championship" />);
    const trigger = screen.getByRole("button", {
      name: "Add to calendar: Championship fixtures",
    });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    const subscribe = await screen.findByRole("menuitem", { name: "Subscribe in calendar app" });
    expect(subscribe).toHaveAttribute(
      "href",
      `webcal://${window.location.host}/api/calendar/tournament/r1.ics`,
    );
    expect(screen.getByRole("menuitem", { name: "Download .ics file" })).toHaveAttribute(
      "href",
      "/api/calendar/tournament/r1.ics",
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy calendar link" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/api/calendar/tournament/r1.ics`,
      ),
    );
    expect(toast.success).toHaveBeenCalledWith("Calendar link copied");
  });
});
