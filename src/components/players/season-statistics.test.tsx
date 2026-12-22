import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SeasonStatistics } from "./season-statistics";

const batting = [
  {
    match_id: "a",
    runs_scored: 104,
    balls_faced: 60,
    is_out: false,
    created_at: "2025-03-01T10:00:00Z",
  },
  {
    match_id: "b",
    runs_scored: 20,
    balls_faced: 20,
    is_out: true,
    created_at: "2026-01-10T10:00:00Z",
  },
];

/** One a match played: the third with nothing but a catch in it. */
const fielding = [
  { match_id: "a", catches: 0, stumpings: 0, run_outs: 0, created_at: "2025-03-01T10:00:00Z" },
  { match_id: "b", catches: 1, stumpings: 0, run_outs: 0, created_at: "2026-01-10T10:00:00Z" },
  { match_id: "c", catches: 2, stumpings: 0, run_outs: 1, created_at: "2026-02-10T10:00:00Z" },
];

const show = () =>
  render(
    <SeasonStatistics batting={batting} bowling={[]} fielding={fielding} />,
  );
const pick = (season: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: "Season" }));
  fireEvent.click(screen.getByRole("option", { name: season }));
};
/** The figure on the tile with this name. */
const tile = (label: string) =>
  screen.getAllByText(label)[0]!.closest("[data-stat], div")!.parentElement!
    .textContent;

describe("SeasonStatistics", () => {
  it("shows career figures first, with fielding", () => {
    show();
    expect(screen.getByText("Fielding")).toBeInTheDocument();
    expect(tile("Matches")).toContain("3");
    expect(tile("Runs")).toContain("124");
  });

  it("counts a season's matches as all time does: one with only a catch too", () => {
    show();
    pick("2026");
    expect(tile("Matches")).toContain("2");
    expect(tile("Catches")).toContain("3");
    expect(screen.getByText("Fielding")).toBeInTheDocument();
    pick("2025");
    expect(tile("Matches")).toContain("1");
  });

  it("offers each season with a record", () => {
    show();
    fireEvent.click(screen.getByRole("combobox", { name: "Season" }));
    const list = screen.getByRole("listbox");
    expect(
      within(list)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["All time", "2026", "2025"]);
  });

  it("has no season picker without records", () => {
    render(<SeasonStatistics batting={[]} bowling={[]} fielding={[]} />);
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
