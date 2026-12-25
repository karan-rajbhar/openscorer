// @vitest-environment node
import { environmentManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { auctionOf, poolOf } from "~/lib/auction/parse";
import type { AuctionRegistration } from "~/lib/auction/types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import type { MyPlayer } from "~/lib/my-players";
import { nameSoundKey, playerMatches, type FoundPlayer } from "~/lib/player-search";
import { feels, parts } from "./__fixtures__/parts";

// As in `run-page.test.tsx`: the page is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render, within } = await import("@testing-library/react");
// Loaded before there was a window, the queries would take this for a server and try nothing again by themselves.
environmentManager.setIsServer(() => false);

/** What the server has, and who is on OpenScorer for the search. */
const state = { ds: new MemoryDataSource(), found: [] as FoundPlayer[], mine: [] as MyPlayer[] };
/** What becomes of what the phone sends: it gets through, nothing does, only the answer is lost, or the server is older than the app. */
let line: "good" | "none" | "deaf" | "old" = "good";
/** Whether the search answers. */
let searches = true;
/** Each action that left the phone, how often it read the list, and each name searched. */
const out: string[] = [];
let reads = 0;
const asked: string[] = [];
const said: string[] = [];
const shared: string[] = [];
/** What is read out to who cannot see the page. */
const heard: string[] = [];
/** What stands under the sheet's title. An iPhone's still shows it as it slides away. */
let under: string | null | undefined;
/** How large the phone's letters are. Its width is 360. */
let letters = 1;
let refresh: () => Promise<unknown> = async () => undefined;

const say = (kind: string) => (text: string, more?: { description?: string }) => void said.push([kind, text, more?.description].filter(Boolean).join(": "));
interface Tapped { children?: ReactNode; testID?: string; title: string; note?: string | null; end?: ReactNode; footer?: ReactNode; open?: boolean; action?: string; onAction?: () => void; onPress?: () => void; onClose?: () => void }
const own: Record<string, unknown> = {
  T: ({ children }: Tapped) => <p>{children} </p>,
  AccessibilityInfo: { announceForAccessibility: (text: string) => void heard.push(text) },
  useTextScale: () => letters,
  // With the phone's own back key.
  Sheet: ({ open, title, note, children, footer, onClose }: Tapped) => ((under = note), open ? <section data-testid="sheet">{title} {note} {children} {footer} <button type="button" data-testid="back" onClick={onClose} /></section> : null),
  // One without a tap is none: its button at the end is. `lines`: what is longer than so many is cut (0: nothing is).
  Row: ({ title, note, end, testID = title, titleLines = 2, noteLines = 2, onPress }: Tapped & { titleLines?: number; noteLines?: number }) =>
    (onPress ? <button type="button" data-testid={testID} onClick={onPress}>{title} {note}</button> : <div data-testid={testID} data-lines={`${titleLines} ${noteLines}`}>{title} {note} {end}</div>),
  SwitchRow: ({ title, on, onToggle, testID }: Tapped & { on: boolean; onToggle: () => void }) => <button type="button" data-testid={testID} onClick={onToggle}>{title}: {on ? "on" : "off"}</button>,
  SectionTitle: ({ title, action, onAction }: Tapped) => <h2>{title} {action ? <button type="button" onClick={onAction}>{action}</button> : null}</h2>,
  Empty: ({ title, note }: Tapped) => <section>{title} {note}</section>,
  CouldNotLoad: ({ what }: { what: string }) => <section>Could not load {what}</section>,
  useKeptFresh: (lists: [{ refetch: () => Promise<unknown> }][]) => ({ refresh: () => Promise.all(lists.map(([list]) => list.refetch())), now: new Date() }),
  usePull: (pull: () => Promise<unknown>) => { refresh = pull; },
  Share: { share: async ({ message }: { message: string }) => void shared.push(message) },
  toast: { success: say("good"), error: say("error"), info: say("info") },
};
const page = new Proxy(own, { get: (of, name: string) => of[name] ?? (parts as Record<string, unknown>)[name], has: (_of, name) => name !== "then" });

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "field", "go", "keyboard-room", "list", "screen", "sheet", "states", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["bridge/haptics", "bridge/toast", "data/in-front", "data/matches"].map((name) => `@/${name}`),
]) vi.doMock(file, () => page);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
for (const own of ["bridge/env", "claims/claims", "data/list-query", "data/pages", "data/use-sending", "teams/found-players", "tournaments/send", "ui/load-state"]) vi.doMock(`@/${own}`, () => vi.importActual(`${APP}/src/${own}`));
vi.doMock("server-only", () => ({}));
vi.doMock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.doMock("~/lib/auth", () => ({ useAuth: () => ({ user: { id: "org" }, loading: false }) }));
vi.doMock("~/lib/firebase/server-ds", () => ({ serverDataSource: () => state.ds }));
vi.doMock("~/lib/firebase/server", () => ({ createServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "org" } } }) }, rpc: async () => ({ data: null, error: null }) }) }));
const { QueryBuilder } = await import("~/lib/firebase/query-builder");
const { builderContextFor } = await import("~/lib/firebase/server-client");
vi.doMock("~/lib/firebase/client", () => ({
  getFirebaseDb: () => null,
  createClient: () => ({ from: (table: "tournaments") => new QueryBuilder(builderContextFor(state.ds, null).ctx, table) }),
}));
vi.doMock("~/lib/firebase/realtime", () => ({ readDoc: (_db: unknown, table: string, id: string) => state.ds.getById(table, id) }));

/** The site's own actions, 100 ms away. */
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
type Action = (...args: unknown[]) => Promise<unknown>;
const real = await vi.importActual<Record<string, Action>>("~/app/tournaments/auction-actions");
const sending = ["setAuctionRegistrationOpen", "approveAuctionRegistration", "rejectAuctionRegistration"].map((name) => [name, async (...args: unknown[]) => {
  out.push([name.replace("AuctionRegistration", ""), ...args.slice(1).map((a) => (typeof a === "string" ? nameOf(a) : JSON.stringify(a)))].join(" "));
  await wait(100);
  if (line === "none") throw new TypeError("fetch failed");
  if (line === "old") throw new Error(`tournaments/${name}: unknown_action`);
  const answer = await real[name]!(...args);
  if (line === "deaf") throw new TypeError("fetch failed");
  return answer;
}]);
/** The list as it was when it was asked for: what is decided on its way here is not in it. */
const reading = async (id: string) => {
  reads += 1;
  const answer = await real.getAuctionRegistrations!(id);
  await wait(100);
  if (line !== "good") throw new TypeError("fetch failed");
  return answer;
};
vi.doMock("~/app/tournaments/auction-actions", () => ({ ...Object.fromEntries(sending), getAuctionRegistrations: reading }));

const { approveRegistration, createAuction, rejectRegistration, setRegistrationOpen, submitRegistration } = await import("~/lib/auction/store");
const { retryEvery } = (await import("../../../mobile/src/ui/load-state" as string)) as { retryEvery: (state: unknown) => number | false };
const { Registration } = (await import("../../../mobile/src/auction/setup/registration" as string)) as { Registration: ComponentType<{ now: unknown }> };

const rows = () => state.ds.all("auction_registrations") as unknown as AuctionRegistration[];
const nameOf = (id: string) => rows().find((r) => r.id === id)?.name ?? id;
const idOf = (name: string) => rows().find((r) => r.name === name)!.id;
const status = (name: string) => rows().find((r) => r.name === name)!.status;
const pool = async () => poolOf(await state.ds.getById("auction_pool", "t1"))!.players;

/** Sent in one after the other, a minute apart: the last one is on top. */
async function sendIn(...names: (string | Parameters<typeof submitRegistration>[2])[]) {
  for (const who of names) {
    vi.setSystemTime(Date.now() + 60_000);
    await submitRegistration(state.ds, "t1", typeof who === "string" ? { name: who } : who);
  }
}

/** The page as an organiser has it. What the server has reaches it by the auction's documents, `tell`. */
async function open() {
  // As the app has it (`_layout.tsx`), but for the two tries more.
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, refetchInterval: (query) => retryEvery(query.state) } } });
  const now = async () => {
    const auction = auctionOf(await state.ds.getById("auctions", "t1"))!;
    return { there: "here", id: "t1", auction, status: auction.status, pool: poolOf(await state.ds.getById("auction_pool", "t1")) };
  };
  const at = (props: { now: unknown }) => <QueryClientProvider client={queries}><Registration {...props} /></QueryClientProvider>;
  const drawn = render(at({ now: await now() }));
  const tell = async () => drawn.rerender(at({ now: await now() }));
  const pass = async (ms: number) => {
    for (let left = ms; left > 0; left -= 50) await act(() => vi.advanceTimersByTimeAsync(50));
    await act(tell);
  };
  await pass(300);
  const sheet = () => drawn.queryByTestId("sheet");
  const words = (of: HTMLElement | null) => of?.textContent?.replace(/\s+/g, " ").trim() ?? null;
  return {
    pass,
    /** The page pulled down, and the time it takes. */
    async pull() { act(() => void refresh()); await pass(300); },
    /** The sheet alone; null: it is closed. */
    sheet: () => words(sheet()),
    all: () => words(drawn.container)!,
    says: (id: string) => words(drawn.queryByTestId(id)),
    waiting: () => drawn.queryAllByTestId(/^sent-/).map((r) => r.dataset.testid!.slice(5)),
    tap: (id: string) => {
      const within_ = sheet() ? within(sheet()!) : drawn;
      fireEvent.click(within_.queryByTestId(id) ?? within_.getByText(id));
    },
    tapFirst: (id: string) => { fireEvent.click(drawn.getAllByTestId(id)[0]!); },
    off: (id: string) => (drawn.getByTestId(id) as HTMLButtonElement).disabled,
    lines: (id: string) => drawn.getByTestId(id).dataset.lines,
    type: (value: string) => { fireEvent.input((sheet() ? within(sheet()!) : drawn).getByTestId("search"), { target: { value } }); },
    /** Opened, and long enough there to be tapped. */
    async begin(name: string) { fireEvent.click(drawn.getByTestId(`sent-${name}`)); await pass(1000); },
  };
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T09:00:00"));
  localStorage.clear();
  state.ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Organiser" }, { id: "u1", full_name: "Ravi Kumar", username: "ravik" }],
    teams: [{ id: "lions", name: "Lions" }, { id: "tigers", name: "Tigers" }],
    team_players: [{ id: "tp1", team_id: "lions", user_id: "u1" }],
    tournaments: [{ id: "t1", name: "Harvest Cup", created_by: "org", club_id: "club1" }],
  });
  state.found = [{ id: "u1", name: "Ravi Kumar", username: "ravik", matches: 42 }];
  state.mine = [];
  await createAuction(state.ds, "org", "t1");
  await setRegistrationOpen(state.ds, "org", "t1", true);
  line = "good";
  searches = true;
  letters = 1;
  reads = 0;
  for (const list of [out, asked, said, shared, heard, feels]) list.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname, searchParams } = new URL(url, "https://example.test");
    await wait(100);
    if (pathname === "/api/players/mine") return Response.json({ players: state.mine });
    const query = searchParams.get("q")!;
    asked.push(`${query} of ${searchParams.get("club")}`);
    if (!searches || line === "none") throw new TypeError("fetch failed");
    const found = state.found.filter((p) => playerMatches(query, p) || nameSoundKey(p.name) === nameSoundKey(query));
    return Response.json({ players: found.slice(0, 15), more: found.length >= 15 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("whether players can send in their names", () => {
  it("turns at once, and once however often it is tapped", async () => {
    const p = await open();
    expect(p.says("registration-open")).toBe("Players can send in their names: on");
    p.tap("registration-open");
    expect(p.says("registration-open")).toContain("off");
    p.tap("registration-open");
    expect(p.says("registration-open")).toContain("off");
    expect(p.says("registration-link")).toBeNull();
    await p.pass(200);
    expect(out).toEqual(["setOpen false"]);
    expect(p.says("registration-open")).toContain("off");
    p.tap("registration-open");
    await p.pass(200);
    expect(p.says("registration-open")).toContain("on");
  });

  it("goes back when nothing gets through, and says so", async () => {
    const p = await open();
    line = "none";
    p.tap("registration-open");
    await p.pass(200);
    expect(p.says("registration-open")).toContain("on");
    expect(said).toEqual(["error: Could not reach the server. Try again."]);
  });

  it("goes back when the app is there before the site, and does not blame the line", async () => {
    const p = await open();
    line = "old";
    p.tap("registration-open");
    await p.pass(200);
    expect(p.says("registration-open")).toContain("on");
    expect(said).toEqual(["error: The server does not know this yet. Try again in a few minutes."]);
  });

  it("follows another organiser's hand, before one's own and after", async () => {
    const p = await open();
    const other = async (open: boolean) => { await setRegistrationOpen(state.ds, "org", "t1", open); await p.pass(50); };
    await other(false);
    expect(p.says("registration-open")).toContain("off");
    p.tap("registration-open");
    await p.pass(200);
    await other(false);
    expect(p.says("registration-open")).toContain("off");
  });

  it("sends the link in the site's words, with what the tournament is called by now", async () => {
    await state.ds.update("tournaments", "t1", { name: "Harvest Cup 2027" });
    const p = await open();
    p.tap("registration-link");
    expect(shared).toEqual([expect.stringMatching(/^Player auction for Harvest Cup 2027 on OpenScorer\n.*https?:\/\/\S+\/tournaments\/t1\/auction\/register\n/)]);
  });
});

describe("the names sent in", () => {
  it("are there with what each said, the latest first, and none before there are any", async () => {
    const p = await open();
    expect(p.all()).toContain("No names yet");
    await sendIn({ name: "Asha Rao", role: "bowler", batting_hand: "left", note: "Sundays only" }, "Kiran Das");
    await p.pull();
    expect(p.waiting()).toEqual(["Kiran Das", "Asha Rao"]);
    expect(p.all()).toContain("2 waiting");
    expect(p.says("sent-Asha Rao")).toBe('Asha Rao Bowler · Left-hand bat "Sundays only" Today 09:01');
  });

  it("are looked through by a name once there are nine", async () => {
    await sendIn(...["Asha", "Binod", "Chetan", "Deepa", "Esha", "Farid", "Gopal", "Hari"]);
    const p = await open();
    expect(p.says("search")).toBeNull();
    await sendIn("Imran");
    await p.pull();
    p.type("dee");
    expect(p.waiting()).toEqual(["Deepa"]);
    p.type("zed");
    expect(p.all()).toContain("Nobody of this name is waiting");
  });

  it("say that they could not be read, and not that there are none", async () => {
    line = "none";
    const p = await open();
    expect(p.all()).toContain("Could not load the names");
    expect(p.all()).not.toContain("No names yet");
  });
});

describe("deciding, one after the other", () => {
  it("adds somebody nobody knows as new, with what they said, and the next one is there by itself", async () => {
    await sendIn("Chetan Shah", { name: "Binod Rai", role: "bowler", note: "Sundays only" }, "Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    expect(p.sheet()).toContain("Asha Rao 2 more after this");
    expect(p.sheet()).toContain('Nobody on OpenScorer is called "Asha Rao".');
    p.tap("new");
    // The second of two taps, and one that comes as the next name does.
    p.tap("new");
    await p.pass(150);
    expect(p.sheet()).toMatch(/^Binod Rai 1 more after this Bowler "Sundays only"/);
    expect(p.sheet()).toContain("Asha Rao is in the player list");
    p.tap("new");
    await p.pass(600);
    expect(out).toEqual(['approve Asha Rao {"create":true}']);
    expect(await pool()).toEqual([expect.objectContaining({ name: "Asha Rao", role: null })]);
    p.tap("new");
    await p.pass(700);
    expect(await pool()).toEqual([expect.objectContaining({ name: "Asha Rao" }), expect.objectContaining({ name: "Binod Rai", role: "bowler" })]);
    expect(p.sheet()).toContain("Chetan Shah The last one waiting");
    p.tap("new");
    await p.pass(200);
    // The last one closes it.
    expect(p.sheet()).toBeNull();
    expect(under).toBe("The last one waiting");
    expect(said).toEqual(["good: Chetan Shah is in the player list: Nobody else is waiting"]);
    expect(p.all()).toContain("Nobody is waiting");
    expect(feels.filter((f) => f === "sent")).toHaveLength(3);
  });

  it("reads out who is next and what is asked: the keys stay where they are", async () => {
    // The same person, three times over.
    await sendIn(...["1", "2", "3"].map((note) => ({ name: "Ravi Kumar", note })), "Binod Rai");
    const p = await open();
    await p.begin("Binod Rai");
    for (const key of ["leave-out", "no", "them-Ravi Kumar", "them-Ravi Kumar", "new"]) {
      p.tap(key);
      await p.pass(700);
    }
    expect(heard).toEqual([
      "Binod Rai is not told. They can send in their name again.",
      "Binod Rai is not added. Next: Ravi Kumar",
      "Ravi Kumar is in the player list. This is another one. Next: Ravi Kumar",
      "Ravi Kumar is in the player list. This is another one. Next: Ravi Kumar",
      "Ravi Kumar is in the player list already. The same person twice splits their runs and wickets. Is this somebody else?",
    ]);
  });

  it("says so when the next one has the same name: the sheet looks as it did", async () => {
    await sendIn("Asha Rao", "ravi kumar", { name: "Ravi Kumar", note: "Sundays only" });
    const p = await open();
    await p.begin("Ravi Kumar");
    p.tap("them-Ravi Kumar");
    await p.pass(150);
    expect(p.sheet()).toMatch(/^ravi kumar 1 more after this .* Ravi Kumar is in the player list\. This is another one /);
    // The second of two taps was for the one before.
    p.tap("them-Ravi Kumar");
    await p.pass(600);
    expect(out).toHaveLength(1);
    p.tap("them-Ravi Kumar");
    await p.pass(700);
    expect(p.sheet()).toMatch(/^Asha Rao .* ravi kumar is in the player list /);
  });

  it("goes on below the one who was tapped, and then above", async () => {
    await sendIn("Deepa", "Chetan", "Binod", "Asha");
    const p = await open();
    await p.begin("Chetan");
    const seen: string[] = [];
    while (p.sheet()) {
      seen.push(p.sheet()!.split(" ")[0]!);
      p.tap("new");
      await p.pass(700);
    }
    expect(seen).toEqual(["Chetan", "Deepa", "Asha", "Binod"]);
  });

  it("asks once before it leaves somebody out", async () => {
    await sendIn("Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    p.tap("leave-out");
    // At its place now, for the second of two taps.
    p.tap("go-back");
    expect(p.sheet()).toContain("Asha Rao is not told. They can send in their name again.");
    p.tap("no");
    await p.pass(600);
    expect(status("Asha Rao")).toBe("pending");
    p.tap("no");
    await p.pass(200);
    expect(status("Asha Rao")).toBe("rejected");
    expect(await pool()).toEqual([]);
    expect(said).toEqual(["info: Asha Rao is not added: Nobody else is waiting"]);
    p.tap("Show");
    expect(p.all()).toContain("Asha Rao Not added · Today 09:0");
  });

  it("is looked up below when it was a mistake: the last decision first, whenever they sent in their name", async () => {
    await sendIn("Asha Rao", "Binod Rai", "Chetan Shah");
    const p = await open();
    for (const name of ["Chetan Shah", "Asha Rao"]) {
      await p.begin(name);
      p.tap("new");
      await p.pass(60_000);
      p.tap("back");
    }
    p.tap("Show");
    expect(p.all()).toContain("Asha Rao Added · Today 09:04 Chetan Shah Added · Today 09:03 ");
  });

  it("takes one step back with the phone's back key, and closes from the first", async () => {
    await sendIn("Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    for (const step of ["look", "leave-out"]) {
      p.tap(step);
      expect(p.says("leave-out")).toBeNull();
      p.tap("back");
      expect(p.says("leave-out")).toBe("Do not add");
      await p.pass(600);
    }
    p.tap("back");
    expect(p.sheet()).toBeNull();
    expect(p.waiting()).toEqual(["Asha Rao"]);
  });
});

describe("who somebody is", () => {
  it("may be a player already: they are put in, and no second one is made", async () => {
    await sendIn("Ravi Kumar");
    const p = await open();
    await p.begin("Ravi Kumar");
    expect(p.sheet()).toContain("Is it one of these? Ravi Kumar Plays for Lions · 42 matches");
    p.tap("them-Ravi Kumar");
    await p.pass(200);
    expect(out).toEqual(['approve Ravi Kumar {"player_id":"u1"}']);
    expect((await pool()).map((x) => x.id)).toEqual(["u1"]);
    expect(state.ds.all("users")).toHaveLength(2);
    expect(p.sheet()).toBeNull();
  });

  it("can be told by all of it: beside the button, on a narrow phone, two teams of long names take four lines", async () => {
    await sendIn("Ravi Kumar");
    const p = await open();
    await p.begin("Ravi Kumar");
    expect(p.lines("Ravi Kumar")).toBe("0 0");
    expect(p.says("Ravi Kumar")).toContain("It is them");
    // Below, where there would be no room beside it.
    letters = 1.4;
    await p.pass(50);
    expect(p.says("Ravi Kumar")).not.toContain("It is them");
    expect(p.says("them-Ravi Kumar")).toBe("It is them");
  });

  it("is asked once more before a second player of a name that is there", async () => {
    await sendIn("Ravee Kumar");
    const p = await open();
    await p.begin("Ravee Kumar");
    p.tap("None of them: add as new");
    // At the same place now, so not by the same finger.
    expect(p.sheet()).toContain("Ravi Kumar is on OpenScorer already (Plays for Lions · 42 matches). The same person twice splits their runs and wickets. Is this somebody else?");
    p.tap("new");
    await p.pass(600);
    expect(out).toEqual([]);
    p.tap("go-back");
    await p.pass(600);
    p.tap("new");
    await p.pass(600);
    p.tap("Yes, add as new");
    await p.pass(200);
    expect((await pool()).map((x) => x.name)).toEqual(["Ravee Kumar"]);
    expect(state.ds.all("users")).toHaveLength(3);
  });

  it("may be any of many of one name: whoever the search found can be chosen, and that there are more is said", async () => {
    state.found = Array.from({ length: 16 }, (_, i) => ({ id: `r${i}`, name: "Ravi Kumar", username: `ravi${i}`, matches: i }));
    await sendIn("Ravi Kumar");
    const p = await open();
    const choices = () => p.sheet()!.match(/It is them/g)?.length;
    await p.begin("Ravi Kumar");
    expect(choices()).toBe(15);
    expect(p.sheet()).toContain("There are more.");
    p.tap("look");
    p.type("Ravi");
    await p.pass(600);
    expect(choices()).toBe(15);
  });

  it("may be one of four hundred: a few of one name are shown, and that there are more is said", async () => {
    await state.ds.update("auction_pool", "t1", { players: Array.from({ length: 399 }, (_, i) => ({ id: `p${i}`, name: `${i % 10 ? "Filler" : "Ravi"} ${i}` })) });
    await sendIn("Ravi");
    const p = await open();
    await p.begin("Ravi");
    expect(p.sheet()!.match(/It is them/g)).toHaveLength(20);
    expect(p.sheet()).toContain("There are more.");
  });

  it("is there without their teams, when those are long in coming", async () => {
    const query = state.ds.query.bind(state.ds);
    vi.spyOn(state.ds, "query").mockImplementation(async (table, ...rest) => {
      if (table === "team_players") await wait(20_000);
      return query(table, ...rest);
    });
    await sendIn("Ravi Kumar");
    const p = await open();
    await p.begin("Ravi Kumar");
    expect(p.off("new")).toBe(true);
    await p.pass(1_000);
    expect(p.sheet()).toContain("Ravi Kumar @ravik · 42 matches It is them");
  });

  it("is not whoever came in above them under the thumb: one's own teams are late on a weak line", async () => {
    await sendIn("Ravi Kumar");
    state.mine = [{ id: "m1", name: "Ravi Kumar", username: null, teams: 12, latest: ["Lions", "Tigers"] }];
    await state.ds.insert("users", [{ id: "m1", full_name: "Ravi Kumar" }]);
    const quick = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/mine")) await wait(2_000);
      return quick(url);
    });
    const p = await open();
    await p.begin("Ravi Kumar");
    expect(p.sheet()).not.toContain("In 12 of your teams");
    while (!p.sheet()!.includes("In 12 of your teams")) await p.pass(50);
    p.tapFirst("them-Ravi Kumar");
    await p.pass(600);
    expect(out).toEqual([]);
    p.tapFirst("them-Ravi Kumar");
    await p.pass(200);
    expect(out).toEqual(['approve Ravi Kumar {"player_id":"m1"}']);
  });

  it("is them at the first tap, in the moment the search answers", async () => {
    await sendIn("Bunty", "Ravi Kumar");
    await approveRegistration(state.ds, "org", "t1", idOf("Bunty"), { player_id: "u1" });
    state.found.push({ id: "r2", name: "Ravee Kumar", matches: 3 });
    const quick = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/search")) await wait(2_000);
      return quick(url);
    });
    const p = await open();
    await p.begin("Ravi Kumar");
    while (!p.sheet()!.includes("Ravee Kumar")) await p.pass(50);
    p.tap("them-Ravi Kumar");
    await p.pass(200);
    expect(out).toEqual(['approve Ravi Kumar {"player_id":"u1"}']);
  });

  it("is them at the first tap, whoever comes in below them meanwhile", async () => {
    await sendIn("Bunty", "Ravi Kumar");
    await approveRegistration(state.ds, "org", "t1", idOf("Ravi Kumar"), { player_id: "u1" });
    state.found.push({ id: "r2", name: "Ravi Sen", matches: 3 });
    const p = await open();
    await p.begin("Bunty");
    p.tap("look");
    p.type("Rav");
    await p.pass(600);
    p.type("Ravi");
    while (!p.sheet()!.includes("Ravi Sen")) await p.pass(50);
    p.tap("them-Ravi Kumar");
    await p.pass(200);
    expect(out).toEqual(['approve Bunty {"player_id":"u1"}']);
  });

  it("can be found by another name", async () => {
    await sendIn("Bunty");
    const p = await open();
    await p.begin("Bunty");
    expect(p.sheet()).toContain('Nobody on OpenScorer is called "Bunty".');
    p.tap("look");
    // Their keyboard takes the place of the other two answers.
    expect(p.says("new")).toBeNull();
    p.type("@ravik");
    await p.pass(1000);
    p.tap("them-Ravi Kumar");
    await p.pass(200);
    expect(out).toEqual(['approve Bunty {"player_id":"u1"}']);
    p.tap("Show");
    expect(p.all()).toContain("Bunty Added as Ravi Kumar · Today 09:0");
  });

  it("is typed by the organiser where only a number was sent in", async () => {
    await sendIn("Asha");
    await state.ds.update("auction_registrations", idOf("Asha"), { name: "98765 43210" });
    const p = await open();
    await p.begin("98765 43210");
    expect(p.sheet()).toContain("A number or an address was sent in, not a name.");
    expect(p.says("new")).toBe("Type their name");
    p.tap("new");
    await p.pass(700);
    // Nobody is called by a username or a number.
    for (const none of ["@asha", "98765"]) {
      p.type(`${none}43210`);
      await p.pass(1000);
      expect(p.says("new")).toBeNull();
    }
    p.type("Asha Rao");
    await p.pass(1000);
    p.tap("new");
    await p.pass(200);
    expect(out).toEqual(['approve 98765 43210 {"create":true,"name":"Asha Rao"}']);
    expect((await pool()).map((x) => x.name)).toEqual(["Asha Rao"]);
    // The number stays with what was sent in: it may be the only way to reach them.
    p.tap("Show");
    expect(p.all()).toContain("98765 43210 Added as Asha Rao");
  });

  it("is known without the search from the list, or one's own teams", async () => {
    await sendIn("Kiran Das", "Kiran");
    state.mine = [{ id: "m1", name: "Kiran Das", username: null, teams: 12, latest: ["Lions", "Tigers"] }];
    await state.ds.insert("users", [{ id: "m1", full_name: "Kiran Das" }]);
    searches = false;
    const p = await open();
    await p.begin("Kiran");
    expect(p.sheet()).toContain("Kiran Das In 12 of your teams");
    expect(p.sheet()).toContain('Could not check whether "Kiran" is on OpenScorer already.');
    p.tap("them-Kiran Das");
    await p.pass(700);
    // The same person, who sent in their name twice.
    expect(p.sheet()).toContain("Kiran Das In the player list already");
    p.tap("them-Kiran Das");
    await p.pass(200);
    expect((await pool()).map((x) => x.id)).toEqual(["m1"]);
    expect([status("Kiran"), status("Kiran Das")]).toEqual(["approved", "approved"]);
  });
});

describe("the search for a name", () => {
  it("is made for the next one while this one is on screen", async () => {
    await sendIn("Ravi Kumar", "Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    expect(asked).toEqual(["Asha Rao of club1", "Ravi Kumar of club1"]);
    p.tap("new");
    await p.pass(150);
    // Nothing to wait for.
    expect(p.sheet()).toContain("Ravi Kumar Plays for Lions · 42 matches It is them");
    expect(asked).toHaveLength(2);
  });

  it("holds a new player back until it has answered, and no longer", async () => {
    await sendIn("Asha Rao");
    const p = await open();
    let answer: (res: Response) => void = () => undefined;
    vi.stubGlobal("fetch", () => new Promise<Response>((done) => { answer = done; }));
    await p.begin("Asha Rao");
    expect(p.off("new")).toBe(true);
    await act(async () => { answer(Response.json({ players: [], more: false })); });
    await p.pass(50);
    expect(p.off("new")).toBe(false);
    // It was off a moment ago: whoever taps now has not read what it says.
    p.tap("new");
    await p.pass(600);
    expect(out).toEqual([]);
    p.tap("new");
    await p.pass(200);
    expect(out).toEqual(['approve Asha Rao {"create":true}']);
  });
});

describe("a search that failed", () => {
  const COULD_NOT = 'Could not check whether "Ravi Kumar" is on OpenScorer already.';

  it("is seen to be made again at a tap", async () => {
    await sendIn("Ravi Kumar");
    searches = false;
    const p = await open();
    await p.begin("Ravi Kumar");
    expect(p.sheet()).toContain(COULD_NOT);
    searches = true;
    p.tap("Try again");
    await p.pass(50);
    expect(p.sheet()).not.toContain(COULD_NOT);
    expect(p.off("new")).toBe(true);
    await p.pass(150);
    expect(p.sheet()).toContain("Ravi Kumar Plays for Lions · 42 matches");
    expect(asked).toHaveLength(2);
  });

  it("says so all the while it is made again by itself, and holds nobody back", async () => {
    await sendIn("Ravi Kumar");
    searches = false;
    const p = await open();
    await p.begin("Ravi Kumar");
    for (let i = 0; i < 200; i += 1) {
      await p.pass(50);
      expect(p.sheet()).toContain(COULD_NOT);
      expect(p.off("new")).toBe(false);
    }
    expect(asked.length).toBeGreaterThan(1);
  });
});

describe("a decision on a weak line", () => {
  it("stays with the same one when nothing gets through, and goes with the next tap", async () => {
    await sendIn("Binod Rai", "Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    line = "none";
    p.tap("new");
    await p.pass(400);
    expect(said).toEqual(["error: Could not reach the server. Try again."]);
    expect(p.sheet()).toContain("Asha Rao 1 more after this");
    line = "good";
    p.tap("new");
    await p.pass(200);
    expect(p.sheet()).toContain("Binod Rai");
    expect((await pool()).map((x) => x.name)).toEqual(["Asha Rao"]);
  });

  it("is waited for by whoever is opened meanwhile", async () => {
    await sendIn("Binod Rai", "Asha Rao");
    const p = await open();
    await p.begin("Binod Rai");
    let through: () => void = () => undefined;
    const approve = state.ds.getById.bind(state.ds);
    vi.spyOn(state.ds, "getById").mockImplementationOnce(async (...row) => { await new Promise<void>((done) => { through = done; }); return approve(...row); });
    p.tap("new");
    await p.pass(200);
    p.tap("back");
    await p.begin("Asha Rao");
    expect(["new", "leave-out"].map(p.off)).toEqual([true, true]);
    through();
    await p.pass(100);
    expect(["new", "leave-out"].map(p.off)).toEqual([false, false]);
    expect([status("Binod Rai"), status("Asha Rao")]).toEqual(["approved", "pending"]);
  });

  it("goes on when only the answer was lost: the server has it", async () => {
    await sendIn("Binod Rai", "Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    line = "deaf";
    p.tap("new");
    await p.pass(120);
    line = "good";
    await p.pull();
    expect(p.sheet()).toMatch(/^Binod Rai/);
    expect(p.sheet()).toContain("Asha Rao is in the player list");
  });

  it("calls it no mistake when the tap before had done it, and only its answer was lost", async () => {
    await sendIn("Binod Rai", "Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    line = "deaf";
    p.tap("new");
    await p.pass(400);
    expect(said).toEqual(["error: Could not reach the server. Try again."]);
    // The player list, which is live, has them by now. It is not asked whether it is them.
    expect(p.sheet()).not.toContain("Is it one of these?");
    line = "good";
    p.tap("new");
    await p.pass(400);
    expect(said).toHaveLength(1);
    expect(p.sheet()).toMatch(/^Binod Rai/);
    expect(p.sheet()).toContain("Asha Rao is in the player list");
    expect((await pool()).map((x) => x.name)).toEqual(["Asha Rao"]);
  });

  it("is not undone by a list that was read before it", async () => {
    await sendIn("Binod Rai", "Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    p.tap("new");
    await p.pass(50);
    await p.pull();
    expect(p.sheet()).toMatch(/^Binod Rai/);
    expect(p.waiting()).toEqual(["Binod Rai"]);
  });

  it("reads the list again once it is old, and not for each of many names", async () => {
    await sendIn(..."ABCDEFGHIJKL".split("").map((letter) => `Player ${letter}`));
    const p = await open();
    await p.begin("Player L");
    reads = 0;
    for (let i = 0; i < 10; i += 1) {
      p.tap("new");
      await p.pass(700);
    }
    expect([reads, out.length]).toEqual([0, 10]);
    await sendIn("Zubin");
    await p.pass(30_000);
    p.tap("new");
    await p.pass(700);
    expect(reads).toBe(1);
    // Whoever sent in their name meanwhile comes after the others.
    expect(p.sheet()).toMatch(/^Player A 1 more after this/);
  });
});

describe("two organisers at once", () => {
  it.each([["leave-out", "no"], ["new"]])("gives the server's words to who was second, and goes on (%s)", async (...keys) => {
    await sendIn("Binod Rai", "Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    await state.ds.update("tournaments", "t1", { organiser_ids: ["org2"] });
    await approveRegistration(state.ds, "org", "t1", idOf("Asha Rao"), { create: true });
    await state.ds.update("auction_registrations", idOf("Asha Rao"), { decided_by: "org2" });
    for (const key of keys) {
      p.tap(key);
      await p.pass(600);
    }
    expect(said).toEqual(["error: This registration was already decided"]);
    expect(p.sheet()).toMatch(/^Binod Rai/);
    expect(p.sheet()).toContain("Another organiser added Asha Rao");
    expect(status("Asha Rao")).toBe("approved");
  });

  it("closes, and says why, when somebody else decides about the last one", async () => {
    await sendIn("Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    await rejectRegistration(state.ds, "org", "t1", idOf("Asha Rao"));
    await state.ds.update("auction_registrations", idOf("Asha Rao"), { decided_by: "org2" });
    await p.pull();
    expect(p.sheet()).toBeNull();
    expect(said).toEqual(["info: Another organiser left Asha Rao out: Nobody else is waiting"]);
  });
});

describe("a player list that is full", () => {
  it("says what to do first, and offers only who is in it already", async () => {
    const players = Array.from({ length: 400 }, (_, i) => (i ? { id: `full${i}`, name: `Filler ${i}` } : { id: "u1", name: "Ravi Kumar" }));
    await state.ds.update("auction_pool", "t1", { players });
    state.found.push({ id: "r2", name: "Ravee Kumar", matches: 3 });
    await sendIn("Ravi Kumar");
    const p = await open();
    await p.begin("Ravi Kumar");
    expect(p.sheet()).toContain("The player list is full: 400 players. Take somebody out under Players first.");
    expect(["new", "them-Ravee Kumar", "them-Ravi Kumar", "leave-out"].map(p.off)).toEqual([true, true, false, false]);
    p.tap("them-Ravi Kumar");
    await p.pass(200);
    expect(status("Ravi Kumar")).toBe("approved");
    expect(said).toEqual(["good: Ravi Kumar is in the player list: Nobody else is waiting"]);
  });

  it("holds nobody back once another organiser has made room", async () => {
    const players = Array.from({ length: 400 }, (_, i) => ({ id: `full${i}`, name: `Filler ${i}` }));
    await state.ds.update("auction_pool", "t1", { players });
    await sendIn("Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    expect(p.off("new")).toBe(true);
    await state.ds.update("auction_pool", "t1", { players: players.slice(1) });
    await p.pass(50);
    p.tap("new");
    await p.pass(200);
    expect((await pool()).at(-1)).toMatchObject({ name: "Asha Rao" });
  });
});

describe("an auction that is over", () => {
  it("takes no names, and opens nobody", async () => {
    await sendIn("Asha Rao");
    await state.ds.update("auctions", "t1", { status: "finished" });
    const p = await open();
    expect(p.all()).toContain("The auction is over. Nobody can send in a name or be added now.");
    expect(p.says("registration-open")).toBeNull();
    p.tap("sent-Asha Rao");
    expect(p.sheet()).toBeNull();
  });

  it("closes the sheet that is open, and says why", async () => {
    await sendIn("Asha Rao");
    const p = await open();
    await p.begin("Asha Rao");
    await state.ds.update("auctions", "t1", { status: "finished" });
    await p.pass(100);
    expect(p.sheet()).toBeNull();
    expect(said).toEqual(["info: The auction is over: Nobody can be added now"]);
  });
});
