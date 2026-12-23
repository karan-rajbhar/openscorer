import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CardContent, CardFooter, CardHeader } from "./card";

describe("a card's padding", () => {
  // `sm:p-6` beside `p-5` outlived a caller's `p-0`: from 640 px up every
  // flush table and list had a 24 px frame around it.
  it("is the caller's to set, on every screen", () => {
    render(
      <>
        <CardHeader className="p-4">Header</CardHeader>
        <CardContent className="p-0">Content</CardContent>
        <CardFooter className="p-4">Footer</CardFooter>
      </>,
    );
    for (const name of ["Header", "Content", "Footer"]) {
      expect(screen.getByText(name).className).not.toMatch(/\bsm:p/);
    }
    expect(screen.getByText("Content").className).toMatch(/\bp-0\b/);
    expect(screen.getByText("Content").className).not.toMatch(/\bp-5\b/);
  });
});
