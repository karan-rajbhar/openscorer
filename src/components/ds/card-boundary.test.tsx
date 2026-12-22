import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reportClientError = vi.fn();
vi.mock("~/lib/report-error", () => ({
  reportClientError: (...a: unknown[]) => reportClientError(...a),
}));

import { CardBoundary } from "./card-boundary";

/** What a stored venue that is not text does to the card showing it. */
const Bad = () => <p>{{ a: 1 } as never}</p>;

describe("CardBoundary", () => {
  beforeEach(() => {
    // React logs every error it catches.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    reportClientError.mockClear();
  });

  it("keeps the rest of a list when one card cannot be shown", () => {
    render(
      <ul>
        <li>
          <CardBoundary>
            <p>Lions vs Tigers</p>
          </CardBoundary>
        </li>
        <li>
          <CardBoundary>
            <Bad />
          </CardBoundary>
        </li>
      </ul>,
    );
    expect(screen.getByText("Lions vs Tigers")).toBeInTheDocument();
    expect(screen.getByText(/could not be shown/)).toBeInTheDocument();
    expect(reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "boundary" }),
    );
  });

  it("shows the card again once the match is right", () => {
    const { rerender } = render(
      <CardBoundary resetKey="1">
        <Bad />
      </CardBoundary>,
    );
    rerender(
      <CardBoundary resetKey="2">
        <p>Lions vs Tigers</p>
      </CardBoundary>,
    );
    expect(screen.getByText("Lions vs Tigers")).toBeInTheDocument();
  });
});
