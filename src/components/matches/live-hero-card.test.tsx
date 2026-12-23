import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useLiveListMatch: (match: Match) => match,
}));

import { LiveHeroCard } from "./live-hero-card";

describe("LiveHeroCard", () => {
  // The link over the card is at z-1 and the buttons at z-2. Browsers before
  // 2025 make a container query's container a layer of its own: one between
  // the two put Score under the link, and a tap on it opened the match.
  it("has no container between the card and its buttons", () => {
    render(
      <LiveHeroCard
        match={
          makeMatch({ status: "live", innings: [makeInnings()] }) as never
        }
        canScore
        alone
      />,
    );
    const link = screen.getByRole("link", { name: /open the match$/ });
    const card = link.parentElement!;
    let node = screen.getByRole("link", { name: "Score" }).parentElement;
    while (node && node !== card) {
      expect(node.className).not.toMatch(/@container/);
      node = node.parentElement;
    }
    expect(node).toBe(card);
  });
});
