import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useAuth = vi.fn();
vi.mock("~/lib/auth", () => ({ useAuth: () => useAuth() }));
vi.mock("~/lib/hooks/useAccount", () => ({
  useSignOut: () => ({ signOut: vi.fn(), pending: false }),
  useUsername: () => "rahul",
}));
vi.mock("~/lib/theme-provider", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));
vi.mock("~/components/pwa/install-app", () => ({ useInstallApp: () => null }));
vi.mock("~/components/follow/push-settings", () => ({
  NotificationSettings: () => null,
}));
vi.mock("~/components/invite-dialog", () => ({ InviteDialog: () => null }));
vi.mock("~/components/reports/reports-row", () => ({ ReportsRow: () => null }));

import MorePage from "./page";

describe("More", () => {
  beforeEach(() => useAuth.mockReset());

  it("offers a visitor Sign in and the theme, nothing that needs an account", () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    render(<MorePage />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth/login",
    );
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
    expect(screen.queryByText("New match")).toBeNull();
    expect(screen.queryByText("Sign out")).toBeNull();
  });

  it("gives a signed-in user their profile, Create, invites and Sign out", () => {
    useAuth.mockReturnValue({
      user: { id: "u1", user_metadata: { full_name: "Rahul Sharma" } },
      loading: false,
    });
    render(<MorePage />);
    expect(screen.getByRole("link", { name: /Rahul Sharma/ })).toHaveAttribute(
      "href",
      "/players/@rahul",
    );
    for (const name of ["New match", "New team", "New tournament", "New club"]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    // Named as the page it opens (N29).
    expect(screen.getByRole("link", { name: /^Invites/ })).toHaveAttribute(
      "href",
      "/invitations",
    );
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it.each([
    ["a visitor", null],
    ["a signed-in user", { id: "u1", user_metadata: {} }],
  ])("takes %s to Teams and Players, which have no tab", (_who, user) => {
    useAuth.mockReturnValue({ user, loading: false });
    render(<MorePage />);
    expect(screen.getByRole("link", { name: "Teams" })).toHaveAttribute(
      "href",
      "/teams",
    );
    expect(screen.getByRole("link", { name: "Players" })).toHaveAttribute(
      "href",
      "/players",
    );
  });

  const link = (name: RegExp) => screen.queryByRole("link", { name });

  it.each([
    ["a visitor", null],
    ["a signed-in user", { id: "u1", user_metadata: {} }],
  ])("shows %s the policy, the terms and where to write, legible without a mail app", (_who, user) => {
    useAuth.mockReturnValue({ user, loading: false });
    render(<MorePage />);
    expect(link(/^Privacy policy/)).toHaveAttribute("href", "/privacy");
    expect(link(/^Terms/)).toHaveAttribute("href", "/terms");
    expect(link(/^Contact and complaints Grievance Officer: .+, support@openscorer\.in/)).toHaveAttribute(
      "href",
      "/contact",
    );
  });

  it("has the people one blocked and leaving for good, only for who has an account", () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    const { unmount } = render(<MorePage />);
    expect(link(/blocked/)).toBeNull();
    expect(link(/Delete/)).toBeNull();
    unmount();
    useAuth.mockReturnValue({
      user: { id: "u1", user_metadata: {} },
      loading: false,
    });
    render(<MorePage />);
    expect(link(/^People you blocked/)).toHaveAttribute("href", "/blocked");
    expect(link(/^Delete your account/)).toHaveAttribute(
      "href",
      "/account/delete",
    );
    // The last of all: nobody comes past it on the way to something else.
    expect(screen.getAllByRole("link").at(-1)).toBe(
      link(/^Delete your account/),
    );
  });

  it("repeats no tab, and has the way to Search", () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    render(<MorePage />);
    expect(screen.getByRole("link", { name: "Search" })).toHaveAttribute(
      "href",
      "/search",
    );
    for (const tab of ["Home", "Matches", "Clubs", "Tournaments"]) {
      expect(screen.queryByRole("link", { name: tab })).toBeNull();
    }
  });
});
