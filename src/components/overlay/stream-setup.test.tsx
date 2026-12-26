import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hear = vi.hoisted(() => ({ next: (() => undefined) as (doc: unknown) => void }));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, _table: string, _id: string, { next }: typeof hear) => {
    hear.next = next;
    return () => undefined;
  },
}));
vi.mock("~/app/overlay/sponsor-actions", () => ({
  getMatchSponsors: vi.fn(async () => ({ source: null, sourceId: null, sponsors: [] })),
}));
vi.mock("~/components/streaming/channel-picker", () => ({
  ChannelPicker: () => <div data-testid="channel-picker" />,
}));
vi.mock("~/components/matches/match-streamers-section", () => ({
  MatchStreamers: () => <div data-testid="streamers" />,
}));
const toasts = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));

import { DEMO_MATCH_DETAILS } from "~/app/overlay/[matchId]/demo-data";
import type { Sponsor } from "~/lib/firebase/types";
import { applyOverlayPatch, overlayPatchOf } from "~/lib/overlay-state";
import { COLOUR_PAIRS, THE_LOOKS } from "~/lib/overlay/choices";
import { TEST_SAYS } from "~/lib/overlay/desk";
import { DEFAULT_OVERLAY_THEME, OVERLAY_THEMES } from "./overlay-themes";
import { StreamSetup } from "./stream-setup";

const LINK = "https://openscorer.example.com/overlay/m1";
const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.map((c) => JSON.parse(c[1].body as string).payload);
const lastSent = () => sent().at(-1);
const logo = (id: string): Sponsor => ({ id, name: `Sponsor ${id}`, logo_url: `https://s/${id}.webp`, slots: ["corner"] });

const NOBODY = { canProduce: false, scores: false, theirs: null };
const SCORER = { canProduce: true, scores: true, theirs: { source: null, sourceId: null, sponsors: [] } };
function setup(more: Partial<React.ComponentProps<typeof StreamSetup>> = SCORER) {
  const view = render(
    <StreamSetup matchId="m1" overlayUrl={LINK} qrDataUrl="data:image/png;base64,AAAA" match={DEMO_MATCH_DETAILS} {...SCORER} {...more} />,
  );
  // The stream's state was read: nothing was ever set.
  if (more.canProduce !== false) act(() => hear.next(null));
  return view;
}
/** The server stores the latest command, and the page hears of it. */
const store = (before: Parameters<typeof applyOverlayPatch>[0] = null) =>
  act(() => hear.next(applyOverlayPatch(before, overlayPatchOf(lastSent(), Date.now())!, lastSent().id, Date.now())));
const step = (name: string | RegExp) => within(screen.getByRole("heading", { name }).closest("[data-step]")!);

beforeEach(() => {
  window.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver;
  fetchMock.mockReset().mockImplementation(async () => new Response("{}", { status: 200 }));
  toasts.error.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(window, "matchMedia");
});

describe("the stream of a match, on the site", () => {
  it("goes in the order in which it is done", () => {
    setup();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "1The link", "2Add it to your streaming app", "3How it looks", "4Sponsors", "5Does it work?",
      "During the match", "Who else may run the graphics", "The ground's link", "More",
    ]);
  });

  it("gives everybody the link: to copy, to send and to scan", async () => {
    Object.defineProperty(navigator, "share", { value: vi.fn(async () => undefined), configurable: true });
    setup(NOBODY);
    expect(screen.getByLabelText("The link to paste")).toHaveValue(LINK);
    expect(screen.getByAltText("The link as a code to scan")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(LINK));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    // By itself, so that it can be pasted as it comes.
    expect(navigator.share).toHaveBeenCalledWith({ text: LINK });
  });

  it("walks through it on a phone, or on a laptop, with what helps there", () => {
    setup(NOBODY);
    expect(screen.getByText("Open My Studio, then Widget, then Web.")).toBeInTheDocument();
    expect(screen.getByText(/delete the widget/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /OBS Studio/ }));
    expect(screen.getByText("Under Sources, click + and choose Browser.")).toBeInTheDocument();
    expect(screen.getByText(/Refresh cache/)).toBeInTheDocument();
    expect(screen.queryByText(/delete the widget/)).toBeNull();
  });

  it("begins with the laptop on a laptop", () => {
    Object.defineProperty(window, "matchMedia", { value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), configurable: true });
    setup(NOBODY);
    expect(screen.getByRole("radio", { name: /OBS Studio/ })).toBeChecked();
  });

  it("leaves the rest to who may run the graphics, and says so", () => {
    setup(NOBODY);
    expect(screen.queryAllByTestId(/channel-picker|streamers/)).toEqual([]);
    expect(screen.queryByRole("button", { name: /Send a test/ })).toBeNull();
    expect(screen.getByText(/by who scores the match or runs its graphics/)).toBeInTheDocument();
  });

  it("lets only who scores say who else may", () => {
    setup({ canProduce: true, scores: false });
    expect(screen.queryByTestId("streamers")).toBeNull();
    expect(screen.getByTestId("channel-picker")).toBeInTheDocument();
  });
});

describe("how it looks", () => {
  it("changes with a tap: the look, the colours, the place of the bar", async () => {
    setup();
    const look = step(/How it looks/);
    const [other] = OVERLAY_THEMES.filter((t) => t.id !== DEFAULT_OVERLAY_THEME);
    fireEvent.click(look.getByRole("button", { name: new RegExp(`^${other!.label}`) }));
    expect(lastSent()).toMatchObject({ type: "SET_THEME", theme: other!.id });
    // There at once, before the answer.
    expect(look.getByRole("button", { name: new RegExp(`^${other!.label}`), pressed: true })).toBeInTheDocument();
    // Two more before it came: they show too, and follow it.
    fireEvent.click(look.getByRole("button", { name: COLOUR_PAIRS[0]!.name }));
    fireEvent.click(look.getByRole("button", { name: "Top" }));
    expect(look.getAllByRole("button", { pressed: true }).map((b) => b.textContent)).toEqual([expect.stringContaining(other!.label), COLOUR_PAIRS[0]!.name, "Top"]);
    await waitFor(() => expect(sent().slice(1)).toMatchObject([
      { type: "SET_COLOURS", colours: COLOUR_PAIRS[0]!.colours },
      { type: "SET_LAYOUT", layout: "top" },
    ]));
  });

  it("goes back when it did not get there, and says why", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 403 }));
    setup();
    const look = step(/How it looks/);
    fireEvent.click(look.getByRole("button", { name: COLOUR_PAIRS[0]!.name }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledTimes(1));
    expect(look.getByRole("button", { name: THE_LOOKS, pressed: true })).toBeInTheDocument();
  });
});

describe("the sponsors", () => {
  it("are how many, where they show, and where their logos are kept", () => {
    setup({ theirs: { source: "club", sourceId: "c1", sponsors: [logo("a"), logo("b")] } });
    const sponsors = step(/Sponsors/);
    expect(sponsors.getAllByRole("img").map((i) => i.getAttribute("alt"))).toEqual(["Sponsor a", "Sponsor b"]);
    expect(sponsors.getByText("Not on the stream yet.")).toBeInTheDocument();
    expect(sponsors.getByRole("link")).toHaveAttribute("href", "/clubs/c1");
    fireEvent.click(sponsors.getByRole("button", { name: "Put them on the stream" }));
    expect(lastSent()).toMatchObject({ type: "SET_SPONSORS", sponsors: [{ id: "a" }, { id: "b" }] });
    expect(sponsors.getByText(/2 sponsors: they take turns in the corner/)).toBeInTheDocument();
    expect(sponsors.queryByRole("button")).toBeNull();
  });

  it("stay as they are when the club's list could not be read", () => {
    setup({ theirs: null });
    act(() => hear.next(applyOverlayPatch(null, overlayPatchOf({ type: "SET_SPONSORS", sponsors: [{ id: "a", name: "Bay Print" }] }, 1)!, "x", 1)));
    expect(step(/Sponsors/).getByText(/^1 sponsor/)).toBeInTheDocument();
    expect(step(/Sponsors/).queryByRole("button")).toBeNull();
  });

  it("have a page to add them on, where there are none", () => {
    setup({ match: { ...DEMO_MATCH_DETAILS, tournament_id: "t1", club_id: "c1" } });
    expect(step(/Sponsors/).getByRole("link")).toHaveAttribute("href", "/tournaments/t1");
  });
});

describe("a test", () => {
  it("is a line on the stream, taken off once it was seen", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Send a test" }));
    expect(lastSent()).toMatchObject({ type: "SHOW_STRAP", strap: { badge: "Test", title: TEST_SAYS } });
    expect(await screen.findByText(new RegExp(`Look for "${TEST_SAYS}"`))).toBeInTheDocument();
    store();
    fireEvent.click(screen.getByRole("button", { name: "I see it" }));
    expect(lastSent()).toMatchObject({ type: "HIDE_STRAP" });
    expect(screen.queryByRole("button", { name: "I see it" })).toBeNull();
  });

  it("says when it was not sent", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 403 }));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Send a test" }));
    expect(await screen.findByText(/^Not sent\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I see it" })).toBeNull();
  });
});

it("during the match the graphics come by themselves, until that is switched off", () => {
  setup();
  const alone = screen.getByRole("checkbox", { name: /Graphics by themselves/ });
  expect(alone).toBeChecked();
  fireEvent.click(alone);
  expect(lastSent().type).toBe("SET_AUTO");
  expect(Object.values(lastSent().auto as Record<string, { on: boolean }>).some((r) => r.on)).toBe(false);
  expect(alone).not.toBeChecked();
  expect(screen.getByRole("link", { name: /control room/ })).toHaveAttribute("href", "/overlay/m1/control");
});

describe("behind More", () => {
  it("is a link that waits for a late camera, and lines to set it up by", () => {
    setup(NOBODY);
    const more = step("More");
    expect(more.queryByLabelText("The link with it")).toBeNull();
    fireEvent.change(more.getByLabelText("The score is ahead of the picture"), { target: { value: "5" } });
    expect(more.getByLabelText("The link with it")).toHaveValue(`${LINK}?delay=5`);
    fireEvent.click(more.getByRole("checkbox", { name: /Lines at the edges/ }));
    expect(more.getByLabelText("The link with it")).toHaveValue(`${LINK}?delay=5&safe=true`);
    // What changes the stream is not for everybody.
    expect(more.queryByRole("checkbox", { name: /Sound/ })).toBeNull();
  });

  it("is the sound, and how replays are set up", () => {
    setup();
    fireEvent.click(step("More").getByRole("checkbox", { name: /Sound/ }));
    expect(lastSent()).toMatchObject({ type: "TOGGLE_AUDIO", audioEnabled: true });
    expect(step("More").getByText(/turn on the Replay Buffer/)).toBeInTheDocument();
  });
});
