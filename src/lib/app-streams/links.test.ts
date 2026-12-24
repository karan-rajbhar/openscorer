import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { groundLink, matchLink, whatIsOn } from "../../../mobile/src/streams/links";

vi.mock("~/app/matches/queries", () => ({ getMatch: vi.fn(), getLiveMatchState: vi.fn() }));
vi.mock("../../app/overlay/[matchId]/overlay-client", () => ({ OverlayClient: () => null }));
vi.mock("../../app/overlay/channel/[channelId]/channel-overlay", () => ({ ChannelOverlay: () => null }));

const MATCH = "33333333-2222-4333-8444-000000000001";
const askedBy = (link: string) => Promise.resolve(Object.fromEntries(new URL(link).searchParams));
/** What the site's page gives the part that draws. */
const drawnBy = (page: ReactElement<{ children: ReactElement[] }>) => page.props.children.at(-1)!.props;

describe("the links the app hands out", () => {
  it("show a match as large as the window it is in", async () => {
    const link = matchLink("https://site.test", MATCH);
    expect(link).toBe(`https://site.test/overlay/${MATCH}?fit=1`);
    const { default: OverlayPage } = await import("~/app/overlay/[matchId]/page");
    expect(drawnBy(await OverlayPage({ params: Promise.resolve({ matchId: "test" }), searchParams: askedBy(link) }))).toMatchObject({ fit: true });
    expect(drawnBy(await OverlayPage({ params: Promise.resolve({ matchId: "test" }), searchParams: Promise.resolve({}) }))).toMatchObject({ fit: false });
  });

  it("do so for a ground too", async () => {
    const link = groundLink("https://site.test", "ch_1");
    expect(link).toBe("https://site.test/overlay/channel/ch_1?fit=1");
    const { default: ChannelPage } = await import("~/app/overlay/channel/[channelId]/page");
    expect(drawnBy(await ChannelPage({ params: Promise.resolve({ channelId: "ch_1" }), searchParams: askedBy(link) }))).toMatchObject({ channelId: "ch_1", fit: true });
  });
});

it("a ground's link says what is on it", () => {
  const names = { m1: "Ash Rooks v Bay Crows" };
  expect(whatIsOn({ match_id: "m1" }, names)).toBe("Ash Rooks v Bay Crows");
  expect(whatIsOn({ match_id: null }, names)).toBe("Nothing on it");
  // Deleted meanwhile, or not to be read.
  expect(whatIsOn({ match_id: "m2" }, names)).toBe("A match that is gone");
});
