import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClubLogo } from "~/components/clubs/club-logo";
import { TeamLogo } from "~/components/teams/team-logo";
import { Avatar, TeamCrest } from "./avatar";

describe("Avatar", () => {
  it("shows the photo, and the initials when it cannot be loaded", () => {
    const { container } = render(
      <Avatar name="Karan Rajbhar" src="https://example.com/gone.jpg" />,
    );
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://example.com/gone.jpg");
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("KR")).toBeInTheDocument();
  });

  it("shows the initials without a photo", () => {
    render(<Avatar name="Sam Patel" />);
    expect(screen.getByText("SP")).toBeInTheDocument();
  });
});

describe("a team's or a club's picture", () => {
  it.each([
    ["TeamCrest", TeamCrest],
    ["TeamLogo", TeamLogo],
    ["ClubLogo", ClubLogo],
  ])("%s shows the letters when it cannot be loaded", (_, Picture) => {
    const { container } = render(
      <Picture
        name="Royal Tigers"
        shortName="RTG"
        logoUrl="https://example.com/refused.png"
      />,
    );
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://example.com/refused.png");
    // A logo is shown whole: a wide one is not cut at its ends.
    expect(img).toHaveClass("object-contain");
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("RTG")).toBeInTheDocument();
  });

  it("shows them too when it failed before the page could listen", async () => {
    const complete = vi
      .spyOn(HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error("403"));
    render(
      <TeamCrest
        name="Royal Tigers"
        shortName="RTG"
        logoUrl="https://example.com/refused.png"
      />,
    );
    expect(await screen.findByText("RTG")).toBeInTheDocument();
    complete.mockRestore();
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  });
});
