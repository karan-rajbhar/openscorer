import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Columns, TWO_COLUMNS } from "./columns";

function widthOf(px: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(px);
}

const ITEMS = [
  { id: "live", node: <p>At the crease</p> },
  { id: "facts", aside: true, node: <p>Match details</p> },
  { id: "moments", node: <p>Key moments</p> },
];

/** The blocks' words in the page's order: what a screen reader follows. */
const order = (root: HTMLElement) =>
  Array.from(root.querySelectorAll("p"), (p) => p.textContent);

afterEach(() => vi.restoreAllMocks());

describe("Columns", () => {
  it("keeps the given order, one under the other, without room for two", () => {
    widthOf(TWO_COLUMNS - 1);
    const { container } = render(<Columns items={ITEMS} />);
    expect(container.querySelector('[data-columns="2"]')).toBeNull();
    expect(order(container)).toEqual([
      "At the crease",
      "Match details",
      "Key moments",
    ]);
  });

  it("puts the figures and facts in a second column from its own width", () => {
    widthOf(TWO_COLUMNS);
    const { container } = render(<Columns items={ITEMS} />);
    const grid = container.querySelector('[data-columns="2"]')!;
    expect(grid.children).toHaveLength(2);
    expect(order(grid.children[0] as HTMLElement)).toEqual([
      "At the crease",
      "Key moments",
    ]);
    expect(order(grid.children[1] as HTMLElement)).toEqual(["Match details"]);
  });

  it("has one column when one side would be empty", () => {
    widthOf(1200);
    const { container } = render(
      <Columns items={[ITEMS[0], false, null, undefined]} />,
    );
    expect(container.querySelector('[data-columns="2"]')).toBeNull();
    expect(screen.getByText("At the crease")).toBeInTheDocument();
  });
});
