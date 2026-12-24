import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BallChip, OverStrip } from "./ball";

describe("BallChip", () => {
  it("says what happened to a screen reader, in words", () => {
    render(
      <>
        <BallChip kind="run" label="1" />
        <BallChip kind="run" label="2" />
        <BallChip kind="dot" label="0" />
        <BallChip kind="wicket" label="W" />
        <BallChip kind="dot" label="rh" />
        <BallChip kind="dot" label="ro" />
      </>,
    );
    expect(screen.getByText("1 run")).toBeInTheDocument();
    expect(screen.getByText("2 runs")).toBeInTheDocument();
    expect(screen.getByText("dot ball")).toBeInTheDocument();
    expect(screen.getByText("wicket")).toBeInTheDocument();
    // Between two balls, and none itself.
    expect(screen.getByText("retired hurt")).toBeInTheDocument();
    expect(screen.getByText("retired out")).toBeInTheDocument();
    expect(screen.queryByText("1 runs")).toBeNull();
  });
});

describe("OverStrip", () => {
  it("keeps the hidden words of a long over in its own scroll box", () => {
    // They are absolutely placed: with no positioned box around them, those of
    // the balls scrolled out of view made the whole page wider than a phone.
    render(<OverStrip balls={[{ kind: "extra", label: "1wd" }]} total={1} />);
    expect(screen.getByRole("list")).toHaveClass("relative", "overflow-x-auto");
  });
});
