import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PlayerTeamMembership } from "./player-activity-tabs";
import { ProfileTeams } from "./profile-teams";

const teams = (n: number): PlayerTeamMembership[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `m${i}`,
    team: { id: `t${i}`, name: `Team ${i}` },
  }));
const links = () => screen.getAllByRole("link").map((a) => a.textContent);

describe("ProfileTeams", () => {
  it("shows the latest few of a long list, the rest one tap away", () => {
    render(<ProfileTeams teams={teams(15)} />);
    expect(links()).toHaveLength(3);
    expect(links()[0]).toMatch(/Team 0$/);
    const more = screen.getByRole("button", { name: "+12 more teams" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(links()).toHaveLength(15);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(links()).toHaveLength(3);
  });

  it("folds nothing when the button would take as much room", () => {
    render(<ProfileTeams teams={teams(4)} />);
    expect(links()).toHaveLength(4);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("draws nothing for a player in no team", () => {
    const { container } = render(<ProfileTeams teams={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
