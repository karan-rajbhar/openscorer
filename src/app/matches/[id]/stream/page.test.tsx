import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const here = vi.hoisted(() => ({
  user: null as { id: string } | null,
  may: async (): Promise<boolean> => false,
  scores: false,
}));
vi.mock("server-only", () => ({}));
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: here.user } }) },
    rpc: async (name: string) => ({
      data: name === "is_match_admin" && here.scores,
    }),
  }),
}));
vi.mock("~/lib/firebase/permissions", () => ({
  canProduceOverlay: () => here.may(),
}));
vi.mock("~/app/matches/queries", () => ({
  getMatch: async () => ({ data: { id: "m1", title: "Lions v Hawks" } }),
}));
const getMatchSponsors = vi.hoisted(() =>
  vi.fn(async () => ({
    source: "club",
    sourceId: "c1",
    sponsors: [{ id: "a", name: "Bay Print" }],
  })),
);
vi.mock("~/app/overlay/sponsor-actions", () => ({ getMatchSponsors }));
vi.mock("~/lib/match-share-server", () => ({
  requestOrigin: async () => "https://example.com",
}));
vi.mock("~/components/ds/screen", () => ({ ScreenBar: () => null }));
vi.mock("~/components/overlay/stream-setup", () => ({
  StreamSetup: ({
    canProduce,
    scores,
    theirs,
  }: {
    canProduce: boolean;
    scores: boolean;
    theirs: { sponsors: { name: string }[] } | null;
  }) => (
    <p>
      {canProduce ? "Runs the graphics" : "Only looks"}
      {scores && ", names others"}
      {theirs?.sponsors.map((s) => `, ${s.name}`)}
    </p>
  ),
}));

import StreamMatchPage from "./page";

const open = async () =>
  render(await StreamMatchPage({ params: Promise.resolve({ id: "m1" }) }));
const why = () => screen.queryByText(/the invitation no longer holds/);

beforeEach(() => {
  here.user = { id: "ravi" };
  here.may = async () => false;
  here.scores = false;
  getMatchSponsors.mockClear();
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
    expect(screen.getByText(/^Runs the graphics/)).toBeInTheDocument();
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

describe("what the page is given", () => {
  it("is the sponsors, for who runs the graphics", async () => {
    here.may = async () => true;
    await open();
    expect(screen.getByText("Runs the graphics, Bay Print")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the control room" })).toBeInTheDocument();
  });

  it("is that they may name others, for who scores", async () => {
    here.may = async () => true;
    here.scores = true;
    await open();
    expect(screen.getByText(/names others/)).toBeInTheDocument();
  });

  it("is neither for anybody else, and nothing is read for them", async () => {
    await open();
    expect(screen.getByText("Only looks")).toBeInTheDocument();
    expect(getMatchSponsors).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Open the control room" })).toBeNull();
  });

  it("goes without the sponsors when they cannot be read", async () => {
    here.may = async () => true;
    getMatchSponsors.mockRejectedValueOnce(new Error("no answer"));
    await open();
    expect(screen.getByText("Runs the graphics")).toBeInTheDocument();
  });
});
