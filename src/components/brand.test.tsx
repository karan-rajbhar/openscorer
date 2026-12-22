import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark, BrandWordmark } from "./brand";

describe("Brand Components", () => {
  it("renders BrandMark on the brand tile and applies custom classNames", () => {
    const { container } = render(<BrandMark className="custom-test-class" />);
    const span = container.querySelector("span");
    expect(span).toBeInTheDocument();
    expect(span).toHaveClass("custom-test-class");
    expect(span).toHaveClass("bg-brand");

    const svg = container.querySelector("svg");
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute("aria-hidden", "true");
  });

  it("renders BrandWordmark with platform name and red-ball accent dot", () => {
    render(<BrandWordmark />);
    expect(screen.getByText("OpenScorer")).toBeInTheDocument();

    const dot = screen.getByText("OpenScorer").nextElementSibling;
    expect(dot).toHaveClass("bg-ruby");
  });
});
