import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { BestFigures } from "./scorecard";

function widthOf(px: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(px);
}

const BATTERS = [
  {
    name: "Asha Stone",
    href: "/players/p1",
    dismissal: "c J Banks b K Field",
    runs: 64,
    balls: 38,
    fours: 6,
    sixes: 3,
    strikeRate: "168.4",
  },
];
const BOWLERS = [
  {
    name: "Kim Field",
    overs: "4.0",
    maidens: 0,
    runs: 24,
    wickets: 3,
    economy: "6.00",
  },
];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("BestFigures", () => {
  it("has the bowlers under the batters, and beside them once both have room", () => {
    widthOf(719);
    const { unmount } = render(
      <BestFigures batters={BATTERS} bowlers={BOWLERS} />,
    );
    expect(screen.getAllByRole("table")).toHaveLength(1);
    unmount();

    widthOf(720);
    render(<BestFigures batters={BATTERS} bowlers={BOWLERS} />);
    const [batting, bowling] = screen.getAllByRole("table");
    expect(within(batting!).getByText("Asha Stone")).toBeInTheDocument();
    expect(within(bowling!).getByText("Kim Field")).toBeInTheDocument();
  });

  it("has a table for each on the narrowest phones, where the strike rate goes", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 359px)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    render(<BestFigures batters={BATTERS} bowlers={BOWLERS} />);
    expect(screen.getAllByRole("table")).toHaveLength(2);
    // How they got out has a row of its own there.
    expect(screen.getByText("c J Banks b K Field").closest("td")).toHaveAttribute(
      "colspan",
      "6",
    );
  });

  it("marks a fifty and three wickets, names how a batter got out and leads to them", () => {
    render(<BestFigures batters={BATTERS} bowlers={BOWLERS} />);
    expect(screen.getByText("64")).toHaveClass("text-link");
    expect(screen.getByText("3", { selector: "span" })).toHaveClass("text-link");
    expect(screen.getByText("c J Banks b K Field")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Asha Stone" })).toHaveAttribute(
      "href",
      "/players/p1",
    );
  });

  it("has no empty table of who is not known", () => {
    render(<BestFigures batters={[]} bowlers={BOWLERS} />);
    expect(screen.queryByRole("columnheader", { name: "Batter" })).toBeNull();
    expect(
      screen.getByRole("columnheader", { name: "Bowler" }),
    ).toBeInTheDocument();
  });
});
