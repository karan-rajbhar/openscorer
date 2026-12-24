// @vitest-environment node
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { NextRequest } from "next/server";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { SITE_URL } from "../../../mobile/src/bridge/env";
import { NO_REGISTRATION } from "~/components/auction/send-registration";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { back, parts } from "./__fixtures__/parts";

// As in `run-page.test.tsx`: the page is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render } = await import("@testing-library/react");

/** What the server and the phone read, in memory. */
const state = { ds: new MemoryDataSource() };
const auth = { user: null as { id: string; user_metadata: { full_name?: string } } | null, loading: false };
const ways: string[] = [];
const said: string[] = [];
const heard: string[] = [];
/** The tournament the link names. */
let link = "t1";

const say = (kind: string) => (text: string, more?: { description?: string }) => void said.push([kind, text, more?.description].filter(Boolean).join(": "));
const own: Record<string, unknown> = {
  Dock: ({ problem, children }: { problem?: string | null; children: ReactNode }) => <footer data-testid="dock">{problem} {children}</footer>,
  Empty: ({ title, note, action, onAction }: { title: string; note?: string; action?: string; onAction?: () => void }) => <section>{title} {note} {action ? <button type="button" onClick={onAction}>{action}</button> : null}</section>,
  CouldNotLoad: ({ what }: { what: string }) => <section>Could not load {what}</section>,
  LeaveGuard: ({ changed }: { changed: boolean }) => { back.held = changed; return null; },
  go: (path: string) => void ways.push(path),
  toTournament: (id: string) => void ways.push(`tournament ${id}`),
  useKeptFresh: () => ({ refresh: async () => undefined, now: new Date() }),
  toast: { success: say("good"), error: say("error") },
  AccessibilityInfo: { announceForAccessibility: (text: string) => void heard.push(text) },
  useLocalSearchParams: () => ({ id: link }),
};
const page = new Proxy(own, { get: (of, name: string) => of[name] ?? (parts as Record<string, unknown>)[name], has: (_of, name) => name !== "then" });

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "choices", "dock", "field", "go", "leave-guard", "list", "screen", "states", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["auction/entry", "auction/when-there", "bridge/haptics", "bridge/toast", "data/in-front", "data/matches"].map((name) => `@/${name}`),
]) vi.doMock(file, () => page);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
for (const own of ["auction/register-data", "data/list-query", "data/pages", "data/use-sending", "ui/load-state"]) vi.doMock(`@/${own}`, () => vi.importActual(`${APP}/src/${own}`));
vi.doMock("server-only", () => ({}));
vi.doMock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.doMock("~/lib/firebase/server-ds", () => ({ serverDataSource: () => state.ds }));
const { QueryBuilder } = await import("~/lib/firebase/query-builder");
const { builderContextFor } = await import("~/lib/firebase/server-client");
vi.doMock("~/lib/firebase/client", () => ({
  getFirebaseDb: () => null,
  createClient: () => ({ from: (table: "tournaments") => new QueryBuilder(builderContextFor(state.ds, null).ctx, table) }),
}));
vi.doMock("~/lib/firebase/realtime", () => ({ readDoc: (_db: unknown, table: string, id: string) => state.ds.getById(table, id) }));

const { POST } = await import("~/app/api/auction/register/route");
const { createAuction, listRegistrations, setRegistrationOpen } = await import("~/lib/auction/store");
const { default: RegisterPage } = (await import("../../../mobile/src/app/tournaments/[id]/auction/register" as string)) as { default: ComponentType };

/** Whether anything gets through. */
let line = true;
/** Each request that left the phone. */
let sent: unknown[] = [];

/** The page as a link opens it; the server takes 100 ms. */
async function open() {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const at = () => <QueryClientProvider client={queries}><RegisterPage /></QueryClientProvider>;
  const drawn = render(at());
  const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 50) await act(() => vi.advanceTimersByTimeAsync(50)); };
  await pass(200);
  return {
    pass,
    all: () => drawn.container.textContent!.replace(/\s+/g, " ").trim(),
    value: (id: string) => (drawn.getByTestId(id) as HTMLInputElement).value,
    type: (id: string, value: string) => fireEvent.input(drawn.getByTestId(id), { target: { value } }),
    tap: (id: string) => fireEvent.click(drawn.queryByTestId(id) ?? drawn.getByText(id)),
    there: (id: string) => drawn.queryByTestId(id) !== null,
    leave: () => drawn.unmount(),
    async follow(id: string) { link = id; drawn.rerender(at()); await pass(200); },
  };
}
const sentIn = () => listRegistrations(state.ds, "org", "t1");

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T09:00:00Z"));
  state.ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Organiser" }],
    tournaments: [{ id: "t1", name: "Harvest Cup", created_by: "org", club_id: null }],
  });
  await createAuction(state.ds, "org", "t1");
  await setRegistrationOpen(state.ds, "org", "t1", true);
  auth.user = null;
  link = "t1";
  line = true;
  sent = [];
  ways.length = 0;
  said.length = 0;
  heard.length = 0;
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string));
    await new Promise((done) => setTimeout(done, 100));
    if (!line) throw new TypeError("fetch failed");
    // As the app's own `fetch` sends it (`requests.test.ts`).
    return POST(new Request(`${SITE_URL}${path}`, { ...init, headers: { ...(init.headers as object), Host: new URL(SITE_URL).host, Origin: SITE_URL } }) as unknown as NextRequest);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a player's own name, sent in from the app", () => {
  it("reaches the organisers once, however often the button is tapped, and makes no player", async () => {
    const p = await open();
    expect(p.all()).toContain("Harvest Cup");
    p.type("register-name", " Aman Verma ");
    p.tap("choice-all_rounder");
    p.tap("choice-right");
    p.tap("choice-right_arm_off_break");
    p.type("register-note", "Sundays only");
    expect(back.held).toBe(true);
    p.tap("register");
    p.tap("register");
    await p.pass(200);
    expect(sent).toHaveLength(1);
    expect(p.all()).toContain("Your name is in");
    expect(p.all()).toContain("Aman Verma");
    expect(p.there("register")).toBe(false);
    // The button they were on is gone.
    expect(heard).toEqual(["Your name is in"]);
    expect(await sentIn()).toEqual([
      expect.objectContaining({ name: "Aman Verma", role: "all_rounder", batting_hand: "right", bowling_style: "right_arm_off_break", note: "Sundays only", status: "pending" }),
    ]);
    expect(state.ds.all("users")).toHaveLength(1);
    p.tap("Follow the auction");
    expect(ways).toEqual(["/tournaments/t1/auction"]);
  });

  it("asks for a name first, and sends nothing without one", async () => {
    const p = await open();
    p.type("register-name", " A ");
    p.tap("register");
    await p.pass(200);
    expect(p.all()).toContain("Enter your name");
    expect(sent).toEqual([]);
  });

  it("takes a phone number for no name, and says which name was sent", async () => {
    const p = await open();
    p.type("register-name", "98765 43210");
    p.tap("register");
    await p.pass(200);
    expect(p.all()).toContain("Enter your name");
    expect(sent).toEqual([]);
    p.type("register-name", "Asha Rao 98765 43210");
    p.tap("register");
    await p.pass(200);
    expect(p.all()).toContain("Name sent: Asha Rao");
    expect(p.all()).not.toContain("98765");
    expect((await sentIn()).map((r) => r.name)).toEqual(["Asha Rao"]);
  });

  it("stays as it was typed when the line drops, and goes with the next tap", async () => {
    const p = await open();
    p.type("register-name", "Aman Verma");
    p.tap("choice-bowler");
    p.type("register-note", "Sundays only");
    line = false;
    p.tap("register");
    await p.pass(200);
    expect(p.all()).toContain("Could not reach the server. Try again.");
    expect(said).toEqual([]);
    expect([p.value("register-name"), p.value("register-note")]).toEqual(["Aman Verma", "Sundays only"]);
    line = true;
    p.tap("register");
    await p.pass(200);
    expect(p.all()).toContain("Your name is in");
    expect(sent).toEqual([1, 2].map(() => ({ auctionId: "t1", name: "Aman Verma", role: "bowler", note: "Sundays only", website: NO_REGISTRATION.website })));
    expect(await sentIn()).toHaveLength(1);
  });

  it("is not taken for sent by who has left the page meanwhile", async () => {
    for (const gets of [false, true]) {
      line = gets;
      const p = await open();
      p.type("register-name", "Aman Verma");
      p.tap("register");
      p.leave();
      await p.pass(200);
    }
    expect(said).toEqual(["error: Your name is not in: Could not reach the server. Try again.", "good: Your name is in"]);
    expect((await sentIn()).map((r) => r.name)).toEqual(["Aman Verma"]);
  });

  it("is not taken along to another auction, by another link", async () => {
    await state.ds.insert("tournaments", [{ id: "t2", name: "Monsoon Trophy", created_by: "org", club_id: null }]);
    await createAuction(state.ds, "org", "t2");
    await setRegistrationOpen(state.ds, "org", "t2", true);
    const p = await open();
    p.type("register-name", "Aman Verma");
    await p.follow("t2");
    expect(p.all()).toContain("Monsoon Trophy");
    expect(p.value("register-name")).toBe("");
  });

  it("is filled in for who is signed in, to be written over, and empty for somebody else", async () => {
    auth.user = { id: "u1", user_metadata: { full_name: "Asha Rao" } };
    const p = await open();
    expect(p.value("register-name")).toBe("Asha Rao");
    // Nothing of theirs is lost by going back.
    expect(back.held).toBe(false);
    p.type("register-name", "");
    expect(p.value("register-name")).toBe("");
    p.type("register-name", "Asha R");
    p.tap("register");
    await p.pass(200);
    p.tap("Register someone else");
    expect(p.value("register-name")).toBe("");
    expect((await sentIn()).map((r) => r.name)).toEqual(["Asha R"]);
  });
});

describe("an auction that takes no names", () => {
  it("says whom to ask while registration is closed", async () => {
    await setRegistrationOpen(state.ds, "org", "t1", false);
    const p = await open();
    expect(p.all()).toContain("Registration is closed To be in the auction, ask the organiser of Harvest Cup.");
    expect(p.there("register")).toBe(false);
  });

  it("says so as well when it was closed while they typed", async () => {
    const p = await open();
    p.type("register-name", "Aman Verma");
    await setRegistrationOpen(state.ds, "org", "t1", false);
    p.tap("register");
    await p.pass(300);
    expect(p.all()).toContain("Registration is closed");
    expect(p.there("register")).toBe(false);
    expect(await sentIn()).toEqual([]);
  });

  it("shows what came of it once it is over", async () => {
    await state.ds.update("auctions", "t1", { status: "finished" });
    const p = await open();
    expect(p.all()).toContain("The auction is over");
    p.tap("See the squads");
    expect(ways).toEqual(["/tournaments/t1/auction"]);
  });

  it("leads to the tournament that holds none", async () => {
    await state.ds.delete("auctions", "t1");
    const p = await open();
    expect(p.all()).toContain("This tournament has no player auction");
    p.tap("See the tournament");
    expect(ways).toEqual(["tournament t1"]);
  });
});
