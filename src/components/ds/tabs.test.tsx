import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Segmented } from "./tabs";

it("a segmented row that scrolls keeps the chosen one in sight, however it was chosen", () => {
  const row = (value: string) => (
    <Segmented
      label="Filter by status"
      options={["All", "Live", "Results"].map((o) => ({ value: o, label: o }))}
      value={value}
      onChange={() => {}}
    />
  );
  const { rerender } = render(row("All"));
  const track = screen.getByRole("group", { name: "Filter by status" });
  // A 300px window onto 600px of them.
  Object.defineProperty(track, "scrollWidth", { value: 600 });
  Object.defineProperty(track, "clientWidth", { value: 300 });
  track.getBoundingClientRect = () => ({ left: 0, right: 300, width: 300 }) as DOMRect;
  const results = screen.getByRole("button", { name: "Results" });
  results.getBoundingClientRect = () => ({ left: 400, right: 480, width: 80 }) as DOMRect;
  const scrollTo = vi.fn();
  track.scrollTo = scrollTo as never;

  rerender(row("Results"));
  // Its centre (440) to the row's (150).
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 290, behavior: "smooth" });
});
