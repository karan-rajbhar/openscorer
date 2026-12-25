import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { groundsOf, inTheWay, whatIsOn } from "../../../mobile/src/streams/links";
import { channelPath, linkWith, overlayPath } from "~/lib/overlay/channel-link";

vi.mock("~/app/matches/queries", () => ({ getMatch: vi.fn(), getLiveMatchState: vi.fn() }));
vi.mock("../../app/overlay/[matchId]/overlay-client", () => ({ OverlayClient: () => null }));
vi.mock("../../app/overlay/channel/[channelId]/channel-overlay", () => ({ ChannelOverlay: () => null }));

const MATCH = "33333333-2222-4333-8444-000000000001";
const askedBy = (path: string) => Promise.resolve(Object.fromEntries(new URL(path, "https://site.test").searchParams));
/** What the site's page gives the part that draws. */
const drawnBy = (page: ReactElement<{ children: ReactElement[] }>) => page.props.children.at(-1)!.props;

/** Links from before every window got a picture that fits it: they are in streaming apps to this day. */
const old = (path: string) => `${path}?fit=1`;

describe("the links a streaming app is given", () => {
  it("show a match, an old one the same", async () => {
    expect(overlayPath(MATCH)).toBe(`/overlay/${MATCH}`);
    const { default: OverlayPage } = await import("~/app/overlay/[matchId]/page");
    const shown = async (link: string) => drawnBy(await OverlayPage({ params: Promise.resolve({ matchId: "test" }), searchParams: askedBy(link) }));
    expect(await shown(overlayPath("test"))).toMatchObject({ matchId: "test" });
    expect(await shown(old(overlayPath("test")))).toEqual(await shown(overlayPath("test")));
  });

  it("do so for a ground too", async () => {
    const link = channelPath("ch_1");
    expect(link).toBe("/overlay/channel/ch_1");
    const { default: ChannelPage } = await import("~/app/overlay/channel/[channelId]/page");
    const shown = async (link: string) => drawnBy(await ChannelPage({ params: Promise.resolve({ channelId: "ch_1" }), searchParams: askedBy(link) }));
    expect(await shown(link)).toMatchObject({ channelId: "ch_1" });
    expect(await shown(old(link))).toEqual(await shown(link));
    // For a camera that is some seconds late, and to line it up.
    expect(await shown(linkWith(link, { late: 5 }))).toMatchObject({ channelId: "ch_1", delaySeconds: 5, safeZone: false });
    expect(await shown(linkWith(link, { late: 0, edges: true }))).toMatchObject({ delaySeconds: 0, safeZone: true });
    expect(linkWith(link, {})).toBe(link);
  });
});

describe("a ground's link", () => {
  const m1 = { name: "Ash Rooks v Bay Crows", ended: false };
  const matches = { m1, m2: { name: "Cove Owls v Dale Larks", ended: true } };

  it("says what is on it", () => {
    expect(whatIsOn({ match_id: "m1" }, matches)).toBe("Ash Rooks v Bay Crows");
    expect(whatIsOn({ match_id: null }, matches)).toBe("Nothing on it");
    // Deleted meanwhile, or not to be read.
    expect(whatIsOn({ match_id: "m9" }, matches)).toBe("A match that is gone");
  });

  it("is asked for only while another match may still be on it: last week's is no question", () => {
    expect(inTheWay({ match_id: "m1" }, "m3", matches)).toBe(m1.name);
    for (const free of ["m2", "m3", "m9", null]) expect(inTheWay({ match_id: free }, "m3", matches)).toBeNull();
  });
});

it("a match says which grounds' links show it", () => {
  const link = (id: string, name: string, match_id: string | null) => ({ id, name, match_id, club_id: "c1", owner_id: null });
  const links = [link("a", "Main ground", "m1"), link("b", "Second ground", "m2"), link("c", "Pavilion camera", "m1")];
  expect(groundsOf(links, "m1")).toBe("It is on Main ground and Pavilion camera");
  expect(groundsOf(links, "m2")).toBe("It is on Second ground");
  expect(groundsOf(links, "m3")).toBeNull();
});
