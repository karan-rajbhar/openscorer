// @vitest-environment node
import { createContext, createElement, useContext, useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode, type Ref } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { auctionData, player, sale, team } from "~/components/auction/__fixtures__/auction";
import { MAX_PIXELS } from "~/components/auction/squads-share-layout";
import { parts } from "~/lib/app-auction/__fixtures__/parts";
import { summarise } from "~/lib/auction/summary";
import type { AuctionTeam, LiveLast } from "~/lib/auction/types";

// As in `app-auction/run-page.test.tsx`: a document for the app's parts, and `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

/** A dark Android phone. `letters`: how much larger than usual, `tall`: how high a picture turns out on it. */
const phone = { letters: 2, tall: 500, density: 3, draws: true, shots: [] as { wide: number; tall: number; says: string }[], shared: 0, said: [] as string[] };

const flat = (style: unknown) => Object.assign({}, ...[style].flat(9).filter(Boolean)) as Record<string, unknown>;
interface Of { ref?: Ref<unknown>; children?: ReactNode; testID?: string; style?: unknown; accessibilityRole?: string; accessibilityLabel?: string; onLayout?: (e: { nativeEvent: { layout: { height: number } } }) => void }
function View({ ref, children, testID, style, accessibilityRole, accessibilityLabel, onLayout }: Of) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({ ...flat(style), box: box.current }));
  useLayoutEffect(() => onLayout?.({ nativeEvent: { layout: { height: phone.tall } } }), [onLayout]);
  return <div ref={box} data-testid={testID} role={accessibilityRole === "image" ? "img" : undefined} aria-label={accessibilityLabel}>{children}</div>;
}
const Text = ({ children, numberOfLines, style }: Of & { numberOfLines?: number }) => {
  const { fontSize, color } = flat(style);
  return <span data-size={String(fontSize)} data-colour={String(color)} data-lines={numberOfLines}>{children}</span>;
};
const Photo = ({ source, onLoad, onError }: { source: { uri: string }; onLoad?: () => void; onError?: () => void }) => createElement("img", { src: source.uri, onLoad, onError });

const Up = createContext(true);
/** On its way down it is not up, and all of it is still there. */
function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const [was, setWas] = useState(open);
  if (open && !was) setWas(true);
  return was ? <Up value={open}><section data-testid={open ? "sheet" : "gone"}>{title}<button type="button" data-testid="pull-down" onClick={onClose} />{children}</section></Up> : null;
}

const APP = "../../../mobile";
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
vi.doMock(`${APP}/node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs`, () => parts);
vi.doMock(`${APP}/node_modules/expo-image`, () => parts);
vi.doMock(`${APP}/node_modules/react-native`, () => ({
  View, Text, Image: Photo, Share: { share: async ({ message }: { message: string }) => void phone.said.push(message) },
  Platform: { OS: "android", select: ({ default: it }: { default: unknown }) => it }, StyleSheet: { flatten: flat },
  Dimensions: { get: () => ({ fontScale: phone.letters }), addEventListener: () => ({ remove: () => undefined }) },
  useWindowDimensions: () => ({ width: 360, height: 800, scale: phone.density, fontScale: phone.letters }),
  useColorScheme: () => "dark", Appearance: { setColorScheme: () => undefined }, AppState: { addEventListener: () => undefined },
}));
vi.doMock(`${APP}/node_modules/react-native-view-shot`, () => ({
  captureRef: async ({ current }: { current: { width: number; height: number; box: HTMLElement } | null }) => {
    if (!phone.draws || !current) throw new Error("Failed to capture view snapshot");
    phone.shots.push({ wide: current.width, tall: current.height, says: current.box.textContent });
    return "file:///cache/picture.png";
  },
}));
vi.doMock(`${APP}/node_modules/expo-sharing`, () => ({ shareAsync: async () => { phone.shared++; } }));
for (const name of ["matches/match-card", "teams/add-players", "teams/delete-team", "teams/merge-player", "teams/player-views"]) vi.doMock(`${APP}/src/${name}`, () => parts);
vi.doMock("~/lib/hooks/useMatchQueries", () => ({ useUserManagedClubsQuery: () => ({}) }));
vi.doMock("@/ui/sheet", () => ({ Sheet, useSheetUp: () => useContext(Up) }));
for (const name of ["claims/answer", "data/use-act", "files/file-list", "links/calendar", "reports/report-view", "ui/button", "ui/go", "ui/list", "ui/tabs"]) vi.doMock(`@/${name}`, () => parts);
for (const name of ["~/app/clubs/club-teams", "~/app/teams/actions", "~/lib/auth"]) vi.doMock(name, () => parts);
for (const name of ["bridge/env", "data/under-way", "files/app-files", "matches/match-words", "matches/score-picture", "share/picture-view", "share/send-picture", "ui/avatar", "ui/text", "ui/theme"]) vi.doMock(`@/${name}`, () => vi.importActual(`${APP}/src/${name}`));

const load = async <Of,>(file: string) => (await import(/* @vite-ignore */ `${APP}/src/${file}`)) as Of;
interface Page { now: object }
const { useShareSale } = await load<{ useShareSale: (now: object) => { button: ReactNode; sheet: ReactNode } }>("auction/sale-picture");
const { ResultFiles } = await load<{ ResultFiles: ComponentType<Page> }>("auction/result-files");
interface TeamView { at: string }
const { TeamSheet } = await load<{ TeamSheet: ComponentType<{ d: object; viewer: object; open: boolean; view: TeamView; onView: (view: TeamView) => void; onClose: () => void }> }>("teams/team-sheet");

const { SendTimesView } = await load<{ SendTimesView: ComponentType<{ d: object; onClose: () => void }> }>("tournaments/send-times");

const [PHOTO, LOGO] = ["https://pictures.test/asha.webp", "https://pictures.test/lions.webp"];
const LONG = { player: "Venkatanarasimharajuvaripeta Subramaniam Krishnaswamy", team: "Thiruvananthapuram Riverside Thunderbolts Second Eleven", cup: "The Grand Harvest Festival Invitational Twenty20 Cup of the Lower Valley" };
const last: LiveLast = { seq: 1, player_id: "p9", name: "Noor Das", outcome: "sold", team_id: "ta", price: 12_500, at: "2026-12-16T10:00:00.000Z" };

type Options = NonNullable<Parameters<typeof auctionData>[0]>;
function auction(options: Options, name = "Summer League") {
  const docs = auctionData(options);
  return { ...docs, id: "t1", auction: { ...docs.auction!, name }, status: options.status ?? "live", sum: summarise(docs.auction!, docs.pool, docs.results, docs.live) };
}

/** A page with the last sale on it. */
function Sales({ now }: Page) {
  const { button, sheet } = useShareSale(now);
  return <>{button}{sheet}</>;
}
const lions: AuctionTeam = { ...team("ta", "Lions"), logo_url: LOGO };
const sold = (over: Partial<LiveLast> = {}, teams = [lions, team("tb", "Tigers")], avatar_url: string | null = PHOTO) =>
  auction({ teams, last: { ...last, ...over }, more: [player("p9", last.name, { avatar_url, role: "all_rounder" })] });

/** Eight teams of fifteen, all of them with the longest names. */
function eight() {
  const teams = Array.from({ length: 8 }, (_, i) => team(`t${i}`, LONG.team));
  const sales = teams.flatMap(({ id }) => Array.from({ length: 15 }, (_, i) => sale(`${id}-${i}`, LONG.player, id, 1_000_000_000 - i)));
  return auction({ status: "finished", teams, sales }, LONG.cup);
}
const squad = (count: number, name = "Asha Rao") => Array.from({ length: count }, (_, i) => ({ id: `s${i}`, user_id: `u${i}`, role_in_team: i ? "player" : "captain", jersey_number: i ? null : 7, batting_order: i, user: { id: `u${i}`, full_name: name, avatar_url: null, username: null } }));

/** What a team's "⋯" opens. */
function Team({ name = "Lions", club = null, squad }: { name?: string; club?: object | null; squad: object[] }) {
  const [sheet, setSheet] = useState({ open: true, view: { at: "menu" } });
  const team = { id: "ta", name, short_name: null, logo_url: null, club };
  return <TeamSheet {...sheet} d={{ team, squad }} viewer={{ manages: false, claims: {} }} onView={(view) => setSheet({ open: true, view })} onClose={() => setSheet({ ...sheet, open: false })} />;
}
const SQUAD = "Squad as a picture";

/** The times of a cup's matches, a match an hour, long from now. */
function Times({ name = "Mill Cup", team = "Lions", matches = [{}] }: { name?: string; team?: string; matches?: object[] }) {
  const side = (id: string, sideName: string) => ({ id, name: sideName, short_name: null, logo_url: null });
  const all = matches.map((more, i) => ({ id: `m${i}`, status: "scheduled", scheduled_at: new Date(2099, 11, 26, 22 + i).toISOString(), venue: "Mill Lane", team1: side("ta", team), team2: side("tb", "Tigers"), ...more }));
  return <SendTimesView d={{ tournament: { id: "t1", name }, matches: all }} onClose={() => undefined} />;
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
function open(what: ReactNode, by?: string) {
  const page = render(what);
  const tap = (id: string) => { fireEvent.click(page.getByTestId(id)); };
  if (by) tap(by);
  return { ...page, tap, has: (id: string) => page.queryByTestId(id) !== null, photos: () => [...page.container.querySelectorAll("img")] };
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(phone, { tall: 500, density: 3, draws: true, shots: [], shared: 0, said: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a picture in its sheet", () => {
  it("is not made before somebody asks for it", () => {
    const page = open(<Sales now={sold()} />);
    expect(page.photos()).toEqual([]);
    page.tap("share-sale");
    expect(page.photos()).toHaveLength(2);
  });

  it("waits for a photo that is on its way, and is closed once it is sent", async () => {
    const page = open(<Sales now={sold()} />, "share-sale");
    page.tap("share-picture");
    fireEvent.load(page.photos()[0]!);
    await pass(1_000);
    expect(phone.shots).toEqual([]);
    expect(page.has("sheet")).toBe(true);
    // A logo that cannot be had is not waited for.
    fireEvent.error(page.photos()[1]!);
    await pass(200);
    expect([phone.shots.length, phone.shared, page.has("sheet")]).toEqual([1, 1, false]);
    expect(phone.shots[0]!.says).toBe("SOLDNDNoor DasAll-rounderLIto Lions12,500 ptsSummer Leagueopenscorer.in");
  });

  it("goes without a photo that does not come", async () => {
    const page = open(<Sales now={sold()} />, "share-sale");
    page.tap("share-picture");
    await pass(3_000);
    expect(phone.shared).toBe(1);
  });

  it("does not wait where there is none", async () => {
    const page = open(<Sales now={sold({}, [team("ta", "Lions")], null)} />, "share-sale");
    page.tap("share-picture");
    await pass(200);
    expect(phone.shared).toBe(1);
  });

  it("goes once, however often it is tapped", async () => {
    const page = open(<Sales now={sold()} />, "share-sale");
    const key = page.getByTestId("share-picture");
    act(() => { key.click(); key.click(); });
    page.tap("share-link");
    await pass(3_000);
    expect([phone.shared, phone.said]).toEqual([1, []]);
  });

  it("is not sent any more by whoever has closed it", async () => {
    const page = open(<Sales now={sold()} />, "share-sale");
    page.tap("share-picture");
    await pass(500);
    page.tap("pull-down");
    await pass(3_000);
    expect([phone.shots, phone.shared, phone.said]).toEqual([[], 0, []]);
  });

  it("can go as a link, which also goes when it cannot be drawn", async () => {
    const page = open(<Sales now={sold()} />, "share-sale");
    page.tap("share-link");
    await pass(100);
    page.tap("share-sale");
    phone.draws = false;
    page.tap("share-picture");
    await pass(3_000);
    const link = expect.stringMatching(/^Noor Das sold to Lions for 12,500 pts\nhttp.+\/tournaments\/t1\/auction$/) as string;
    expect(phone.said).toEqual([link, link]);
  });

  it("is no larger than a phone can draw, and else as large as it is", async () => {
    phone.tall = 1_700;
    const page = open(<ResultFiles now={eight()} />, "squads-picture");
    page.tap("share-picture");
    await pass(200);
    const { wide, tall } = phone.shots[0]!;
    expect(wide * tall * phone.density ** 2 / MAX_PIXELS).toBeCloseTo(1);
    phone.tall = 500;
    const one = open(<Sales now={sold({}, [team("ta", "Lions")], null)} />, "share-sale");
    one.getAllByTestId("share-picture").at(-1)!.click();
    await pass(200);
    expect(phone.shots[1]).toMatchObject({ wide: 360, tall: 500 });
  });
});

describe("the sale that is shared", () => {
  it("stays the one that was tapped when the next player is sold", async () => {
    const page = open(<Sales now={sold()} />, "share-sale");
    const next: LiveLast = { ...last, seq: 2, player_id: "p2", name: "Bala Iyer", team_id: "tb", price: 300 };
    page.rerender(<Sales now={auction({ teams: [lions, team("tb", "Tigers")], sales: [sale("p9", last.name, "ta", 12_500), sale("p2", "Bala Iyer", "tb", 300)], last: next })} />);
    page.tap("share-picture");
    await pass(3_000);
    expect(phone.shots[0]!.says).toContain("Noor Das");
    page.tap("share-sale");
    expect(page.getByTestId("sheet").textContent).toContain("Bala Iyer");
  });

  it("goes with an Undo, and does not come back when the same is sold again", () => {
    const page = open(<Sales now={sold()} />, "share-sale");
    page.rerender(<Sales now={auction({ teams: [lions, team("tb", "Tigers")] })} />);
    expect([page.has("share-sale"), page.has("sheet")]).toEqual([false, false]);
    page.rerender(<Sales now={sold()} />);
    expect([page.has("share-sale"), page.has("sheet")]).toEqual([true, false]);
  });
});

describe("a team's squad", () => {
  it("is behind its ⋯ once somebody is in it, and has everybody in their order", async () => {
    expect(open(<Team squad={[]} />).has(SQUAD)).toBe(false);
    cleanup();
    const [captain, keeper] = [squad(1, "Bala Iyer")[0]!, { ...squad(2)[1]!, role_in_team: "wicket_keeper" }];
    const page = open(<Team squad={[keeper, captain]} />, SQUAD);
    page.tap("share-picture");
    await pass(200);
    expect(phone.shots[0]!.says).toBe("LILions2 playersBIBala IyerCaptain · No. 7ARAsha RaoWicket-keeperopenscorer.in");
  });

  it("goes as the link to it when it cannot be drawn", async () => {
    phone.draws = false;
    open(<Team squad={squad(2)} />, SQUAD).tap("share-picture");
    await pass(200);
    expect(phone.said).toEqual([expect.stringMatching(/^Lions: squad\nhttp.+\/teams\/ta\?tab=squad$/)]);
  });
});

describe("the times of a tournament's matches", () => {
  const NIGHT = [{ venue: "Mill Lane, pitch 1" }, { venue: "Mill Lane, pitch 2" }, { venue: "Mill Lane, pitch 1", stage: "knockout", title: "Final: Lions vs Tigers" }];

  it("are on the picture day by day, with the pitch of each", async () => {
    open(<Times matches={NIGHT} />).tap("share-picture");
    await pass(200);
    expect(phone.shots[0]!.says).toBe("Mill CupMill LaneSat 26 Dec 209922:00Pitch 1LILionsTITigers23:00Pitch 2LILionsTITigersAfter midnight00:00Final, pitch 1LILionsTITigersopenscorer.in");
  });

  it("go in words too", async () => {
    const page = open(<Times matches={NIGHT} />);
    expect(page.getByTestId("share-link").textContent).toBe("Share as text");
    page.tap("share-link");
    await pass(100);
    expect(phone.said).toEqual([expect.stringMatching(/^Mill Cup\nMill Lane\n\nSat 26 Dec 2099\n22:00 Lions v Tigers \(pitch 1\)\n[^]+\nAfter midnight\n00:00 Final: Lions v Tigers \(pitch 1\)\n\nhttp.+\/tournaments\/t1\?tab=fixtures$/)]);
  });
});

describe("on a dark phone with the largest letters", () => {
  const PICTURES: [string, () => { page: ReturnType<typeof open>; names: string[] }][] = [
    ["a sale", () => ({ page: open(<Sales now={{ ...auction({ teams: [team("ta", LONG.team)], last: { ...last, name: LONG.player, price: 1_000_000_000 } }, LONG.cup) }} />, "share-sale"), names: [LONG.player, `to ${LONG.team}`, LONG.cup] })],
    ["all squads", () => ({ page: open(<ResultFiles now={eight()} />, "squads-picture"), names: [LONG.player, LONG.team, LONG.cup] })],
    ["the times", () => ({ page: open(<Times name={LONG.cup} team={LONG.team} matches={[{}, { venue: LONG.cup }]} />), names: [LONG.cup, LONG.team] })],
    ["a team's squad", () => ({ page: open(<Team name={LONG.team} club={{ id: "c1", name: LONG.cup }} squad={squad(15, LONG.player)} />, SQUAD), names: [LONG.player, "Captain · No. 7", LONG.team, LONG.cup] })],
  ];

  const textsOf = (page: ReturnType<typeof open>) => [...page.getByRole("img", { hidden: true }).querySelectorAll<HTMLElement>("[data-size]")];

  it.each(PICTURES)("%s is light, its letters are as anywhere, and no name takes more than two lines", (_, drawn) => {
    phone.letters = 1;
    const sizes = textsOf(drawn().page).map((t) => t.dataset.size);
    cleanup();
    phone.letters = 2;
    const { page, names } = drawn();
    const texts = textsOf(page);
    expect(texts.map((t) => t.dataset.size)).toEqual(sizes);
    // White on black is what this phone has.
    expect(new Set(texts.map((t) => t.dataset.colour))).not.toContain("hsl(0, 0%, 100%)");
    expect([...new Set(texts.map((t) => t.dataset.colour))]).toContain("hsl(0, 0%, 13.3%)");
    for (const name of names) {
      const lines = texts.filter((t) => t.textContent === name).map((t) => Number(t.dataset.lines));
      expect([name, lines.length > 0 && lines.every((n) => n === 1 || n === 2)]).toEqual([name, true]);
    }
  });
});
