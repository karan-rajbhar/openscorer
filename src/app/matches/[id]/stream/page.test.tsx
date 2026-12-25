import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const here = vi.hoisted(() => ({
  user: null as { id: string } | null,
  may: async (): Promise<boolean> => false,
}));
vi.mock("server-only", () => ({}));
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: here.user } }) },
  }),
}));
vi.mock("~/lib/firebase/permissions", () => ({
  canProduceOverlay: () => here.may(),
}));
vi.mock("~/app/matches/queries", () => ({
  getMatch: async () => ({ data: { id: "m1", title: "Lions v Hawks" } }),
  getLiveMatchState: async () => ({ data: null }),
}));
vi.mock("~/lib/match-share-server", () => ({
  requestOrigin: async () => "https://example.com",
}));
vi.mock("~/components/ds/screen", () => ({ ScreenBar: () => null }));
vi.mock("~/components/overlay/stream-setup", () => ({
  StreamSetup: ({ canProduce }: { canProduce: boolean }) => (
    <p>{canProduce ? "Runs the graphics" : "Only looks"}</p>
  ),
}));

import StreamMatchPage from "./page";

const open = async () =>
  render(await StreamMatchPage({ params: Promise.resolve({ id: "m1" }) }));
const why = () => screen.queryByText(/the invitation no longer holds/);

beforeEach(() => {
  here.user = { id: "ravi" };
  here.may = async () => false;
});

describe("the page an invitation to run a stream's graphics leads to", () => {
  it("says to whoever may not that it no longer holds, and whom to ask", async () => {
    await open();
    expect(screen.getByText("Only looks")).toBeInTheDocument();
    expect(why()).toHaveTextContent("Ask whoever sent you the link.");
  });

  it("says nothing of it to who may, nor signed out", async () => {
    here.may = async () => true;
    const { unmount } = await open();
    expect(screen.getByText("Runs the graphics")).toBeInTheDocument();
    expect(why()).toBeNull();
    unmount();
    here.user = null;
    await open();
    expect(screen.getByText("Only looks")).toBeInTheDocument();
    expect(why()).toBeNull();
  });

  it("nor when nobody could say whether they may", async () => {
    here.may = async () => Promise.reject(new Error("no answer"));
    await open();
    expect(why()).toBeNull();
  });
});
