import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LandingPage } from "./landing-page";

const mockUseAuth = vi.fn();
vi.mock("~/lib/auth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useMatchesQuery: () => ({ data: [], isLoading: false }),
}));

describe("Landing page hero actions", () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
  });

  it("shows neither Sign in nor New match while auth is resolving", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: true });
    render(<LandingPage />);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("link", { name: "New match" })).toBeNull();
    expect(screen.getAllByTestId("hero-action-loading")).toHaveLength(2);
  });

  it("shows New match for a signed-in user", () => {
    mockUseAuth.mockReturnValue({ user: { id: "u1" }, loading: false });
    render(<LandingPage />);
    expect(screen.getByRole("link", { name: "New match" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("shows Sign in once auth is known to be signed out", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    render(<LandingPage />);
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });
});

// The footer with them is not there on a phone.
it("leads a visitor on a phone to the policy, the terms and our mail", () => {
  mockUseAuth.mockReturnValue({ user: null, loading: false });
  render(<LandingPage />);
  for (const [name, to] of [
    ["Privacy", "/privacy"],
    ["Terms", "/terms"],
    ["Contact", "mailto:support@openscorer.in"],
  ] as const) {
    expect(screen.getByRole("link", { name })).toHaveAttribute("href", to);
  }
});
