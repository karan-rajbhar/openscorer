import { act, cleanup, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The server: what it has of each person, whether it can be reached, and what it was asked. */
const server = vi.hoisted(() => ({
  has: {} as Record<string, number>,
  uid: null as string | null,
  there: true,
  asked: [] as string[],
}));
const answer = async <A,>(what: string, give: () => A) => {
  server.asked.push(what);
  if (!server.there) throw new TypeError("Failed to fetch");
  return give();
};
vi.mock("~/app/terms/actions", () => ({
  getAcceptedTerms: () => answer("which", () => (server.uid ? { version: server.has[server.uid] ?? 0 } : null)),
  acceptTerms: (version: number) => answer(`accepts ${version}`, () => {
    if (!server.uid) return false;
    server.has[server.uid] = version;
    return true;
  }),
}));

import { APP_PAGES, SITE_PAGES } from "../app-links/__fixtures__/pages";
import { accept, keep, useAccepted } from "./accepted";
import { asksOn, useRulesAgain, useTermsQuestion } from "./accepting";
import { TERMS_VERSION } from "./text";

const ASHA = "asha";
const HOME = "/";

/** The app or the site as this person has it open. `at`: goes to another page of it. */
async function open(uid: string | null, path = HOME) {
  server.uid = uid;
  const { result, rerender } = renderHook((of: { uid: string | null; path: string }) => useTermsQuestion(of.uid, of.path), { initialProps: { uid, path } });
  await act(async () => undefined);
  return {
    asks: () => result.current,
    at: async (to: string, as = uid) => {
      server.uid = as;
      await act(async () => rerender({ uid: as, path: to }));
    },
  };
}
const back = () => act(async () => { server.there = true; window.dispatchEvent(new Event("online")); });
/** Closed and opened again: only what the device keeps is left. */
const closeIt = async () => {
  cleanup();
  const kept = { ...localStorage };
  useAccepted.setState(useAccepted.getInitialState(), true);
  localStorage.clear();
  for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value as string);
  await useAccepted.persist.rehydrate();
};

beforeEach(async () => {
  Object.assign(server, { has: {}, uid: null, there: true, asked: [] });
  localStorage.clear();
  await closeIt();
});

describe("who is asked to accept the terms", () => {
  it("not who accepted by signing in: the server is told, once", async () => {
    accept(ASHA);
    const app = await open(ASHA);
    expect(app.asks()).toBe(false);
    expect(server.has).toEqual({ [ASHA]: TERMS_VERSION });
    await app.at("/teams/create");
    await closeIt();
    await open(ASHA);
    expect(server.asked).toEqual([`accepts ${TERMS_VERSION}`]);
  });

  it("who was signed in before there were any: once, on Home", async () => {
    const app = await open(ASHA);
    expect(app.asks()).toBe(true);
    await act(async () => accept(ASHA));
    expect(app.asks()).toBe(false);
    expect(server.has).toEqual({ [ASHA]: TERMS_VERSION });
    await closeIt();
    expect((await open(ASHA)).asks()).toBe(false);
    expect(server.asked).toEqual(["which", `accepts ${TERMS_VERSION}`]);
  });

  it("not on a second phone: the server says so, and is asked no more", async () => {
    server.has = { [ASHA]: TERMS_VERSION };
    expect((await open(ASHA)).asks()).toBe(false);
    await closeIt();
    await open(ASHA);
    expect(server.asked).toEqual(["which"]);
  });

  it("everybody again when the terms have a new version, whatever the device kept", async () => {
    server.has = { [ASHA]: TERMS_VERSION - 1 };
    useAccepted.setState({ uid: ASHA, version: TERMS_VERSION - 1, told: true });
    expect((await open(ASHA)).asks()).toBe(true);
  });

  it("not who is not signed in, nor by the yes of who was here before", async () => {
    expect((await open(null)).asks()).toBe(false);
    expect(server.asked).toEqual([]);
    accept("ravi");
    const app = await open(ASHA);
    expect(app.asks()).toBe(true);
    await app.at(HOME, null);
    expect(app.asks()).toBe(false);
  });
});

describe("without a signal", () => {
  it("nobody is asked, and then as soon as there is one", async () => {
    server.there = false;
    const app = await open(ASHA);
    expect(app.asks()).toBe(false);
    await back();
    expect(app.asks()).toBe(true);
  });

  it("a yes counts here at once, and reaches the server later, on another day too", async () => {
    const app = await open(ASHA);
    server.there = false;
    await act(async () => accept(ASHA));
    expect(app.asks()).toBe(false);
    await closeIt();
    const later = await open(ASHA);
    expect(later.asks()).toBe(false);
    expect(server.has).toEqual({});
    await back();
    expect(server.has).toEqual({ [ASHA]: TERMS_VERSION });
  });
});

describe("where it is asked", () => {
  /** Every page there is, on the site and in the app. */
  const pages = [...new Set([...SITE_PAGES, ...APP_PAGES])].map((page) => page.replace(/\[id\]/g, "x1"));

  it("on Home, and wherever something is made, changed or put in", () => {
    for (const page of [HOME, "/dashboard", "/matches/create", "/teams/create", "/teams/edit", "/teams/x1", "/clubs/x1", "/clubs/streams", "/players/edit", "/players/@asha", "/tournaments/x1", "/sponsors/club/x1"]) {
      expect(asksOn(page), page).toBe(true);
    }
    for (const page of pages.filter((p) => /\/(create|edit)$/.test(p))) expect(asksOn(page), page).toBe(true);
  });

  it("never over a match, an auction or a stream, nor on the way to read them or to leave", () => {
    const never = pages.filter((p) => /^\/matches\/x1|\/auction|^\/overlay|^\/(auth|sign-in|terms|privacy|settings|more|join|account|blocked|reports)\b/.test(p));
    expect(never.length).toBeGreaterThan(20);
    for (const page of never) expect(asksOn(page), page).toBe(false);
    // Lists make nothing.
    for (const page of ["/matches", "/teams", "/clubs", "/players", "/tournaments", "/search"]) expect(asksOn(page), page).toBe(false);
  });

  it("goes as somebody opens a match or the terms, and is there again when they come back", async () => {
    const app = await open(ASHA);
    for (const page of ["/matches/x1/score", "/terms"]) {
      await app.at(page);
      expect(app.asks(), page).toBe(false);
      await app.at(HOME);
      expect(app.asks()).toBe(true);
    }
    expect(server.asked).toEqual(["which"]);
  });

  it("put away, it leaves Home alone until the next visit, and still comes before the first thing they make", async () => {
    const app = await open(ASHA);
    await act(async () => keep({ away: true }));
    expect(app.asks()).toBe(false);
    await app.at("/matches/x1");
    await app.at(HOME);
    expect(app.asks()).toBe(false);
    await app.at("/teams/create");
    expect(app.asks()).toBe(true);
    await closeIt();
    expect((await open(ASHA)).asks()).toBe(true);
  });
});

describe("the rules, in short", () => {
  const START = Date.parse("2026-12-25T10:00:00Z");
  /** So many days after that. */
  const day = (days: number) => vi.spyOn(Date, "now").mockReturnValue(START + days * 24 * 60 * 60 * 1000);
  const again = (uid: string | null = ASHA) => renderHook(() => useRulesAgain(uid)).result.current;
  const ok = () => keep({ since: Date.now() });

  it("come back three months after the yes, and after every OK, and only this device knows", async () => {
    day(0);
    accept(ASHA);
    day(89);
    expect(again()).toBe(false);
    day(90);
    expect(again()).toBe(true);
    await closeIt();
    expect(again()).toBe(true);
    ok();
    expect(again()).toBe(false);
    await closeIt();
    day(179);
    expect(again()).toBe(false);
    day(180);
    expect(again()).toBe(true);
    expect(server.asked).toEqual([]);
  });

  it("wait three months from today for who said yes before that was counted", async () => {
    day(0);
    localStorage.setItem("openscorer-terms", JSON.stringify({ state: { uid: ASHA, version: TERMS_VERSION, told: true }, version: 0 }));
    await closeIt();
    expect(again()).toBe(false);
    expect((await open(ASHA)).asks()).toBe(false);
    // Opened again and again, it is still counted from the first day.
    day(60);
    await closeIt();
    expect(again()).toBe(false);
    day(90);
    await closeIt();
    expect(again()).toBe(true);
  });

  it("do not wait for years where the clock was wrong on that day", async () => {
    day(3 * 365);
    accept(ASHA);
    // It is put right.
    day(0);
    expect(again()).toBe(true);
    ok();
    expect(again()).toBe(false);
    // A little ahead is no matter.
    keep({ since: Date.now() + 60_000 });
    expect(again()).toBe(false);
  });

  it("wait as long on a second phone, where the server knows of the yes", async () => {
    server.has = { [ASHA]: TERMS_VERSION };
    day(0);
    await open(ASHA);
    expect(again()).toBe(false);
    day(90);
    expect(again()).toBe(true);
  });

  it("are never there with the question itself, nor for who is not signed in", async () => {
    day(0);
    accept("ravi");
    day(100);
    expect(again("ravi")).toBe(true);
    expect(again(null)).toBe(false);
    const app = await open(ASHA);
    expect([app.asks(), again()]).toEqual([true, false]);
    // New terms: the question alone.
    useAccepted.setState({ uid: ASHA, version: TERMS_VERSION - 1 });
    expect([app.asks(), again()]).toEqual([true, false]);
    await act(async () => accept(ASHA));
    expect([app.asks(), again()]).toEqual([false, false]);
  });
});

// A phone whose storage is full keeps nothing: nobody may be stuck behind the question because of it.
it("lets them go on when the device can keep nothing", async () => {
  const app = await open(ASHA);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
  await act(async () => accept(ASHA));
  expect(app.asks()).toBe(false);
  expect(server.has).toEqual({ [ASHA]: TERMS_VERSION });
});
