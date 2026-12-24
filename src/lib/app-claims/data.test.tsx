import { act, renderHook, waitFor } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Answer } from "~/lib/claims/types";

// The app has its own copies: its hooks run in the React that draws here.
vi.mock("../../../mobile/node_modules/react", () => vi.importActual("react"));
vi.mock("../../../mobile/node_modules/zustand/esm/index.mjs", () => vi.importActual("zustand"));
const auth = vi.hoisted(() => ({ user: null as { id: string } | null, loading: false }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
const asked = vi.hoisted(() => ({ claimsToAnswer: vi.fn(), findMyself: vi.fn(), myClaims: vi.fn(), playersWithoutAccount: vi.fn(), readPlayerLink: vi.fn(), takePlayerLink: vi.fn(), whoTheyBecame: vi.fn() }));
vi.mock("~/app/players/claims", () => asked);

import { calledLikeMe, stillToAnswer, useMyClaims, useOpenedLink, useToAnswer, useWhoIMayBe, useWhoTheyBecame, useWithoutAccount } from "../../../mobile/src/data/claims";
import { keep, keepFound, keptOf, notThese } from "../../../mobile/src/claims/kept";
import { claim, player, toAnswer } from "./made-up";

const ok = <T,>(data: T): Answer<T> => ({ data, error: null });

/** As the app has it (`_layout`). */
const newQueries = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
let queries: QueryClient;
let uid = "";
let n = 0;
beforeEach(() => {
  uid = `me${++n}`;
  auth.user = { id: uid };
  auth.loading = false;
  queries = newQueries();
  for (const action of Object.values(asked)) action.mockReset();
});
afterEach(() => {
  queries.clear();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

const draw = <P, R>(hook: (props: P) => R, initialProps?: P) =>
  renderHook(hook, { initialProps: initialProps as P, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider> });
/** Time for whatever would be asked. */
const pause = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });

describe("who waits for my answer", () => {
  it("is asked by who runs teams, once, however often Home is drawn", async () => {
    asked.claimsToAnswer.mockResolvedValue(ok([toAnswer()]));
    const home = draw<boolean, ReturnType<typeof useToAnswer>>((on) => useToAnswer(on), false);
    await pause();
    expect(asked.claimsToAnswer).not.toHaveBeenCalled();
    home.rerender(true);
    await waitFor(() => expect(home.result.current.data).toHaveLength(1));
    home.unmount();
    draw(() => useToAnswer(true));
    await pause();
    expect(asked.claimsToAnswer.mock.calls).toEqual([[null]]);
  });

  // The reminder leads to the team's page, which may have been open a moment ago.
  it("is asked anew each time they come back to a team's page", async () => {
    asked.claimsToAnswer.mockResolvedValue(ok([]));
    const { result } = draw(() => useToAnswer(true, "t1"));
    await waitFor(() => expect(result.current.data).toEqual([]));
    asked.claimsToAnswer.mockResolvedValue(ok([toAnswer()]));
    act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
  });

  it("is nobody's business who is not signed in", async () => {
    auth.user = null;
    draw(() => useToAnswer(true, "t1"));
    await pause();
    expect(asked.claimsToAnswer).not.toHaveBeenCalled();
  });

  it("is a part of the page that stays away when it cannot be had", async () => {
    asked.claimsToAnswer.mockResolvedValue({ data: null, error: "Not now" });
    const { result } = draw(() => useToAnswer(true, "t1"));
    await waitFor(() => expect(result.current.isError).toBe(true));
    await pause();
    expect(result.current.data).toBeUndefined();
    expect(asked.claimsToAnswer).toHaveBeenCalledTimes(1);
  });
});

describe("what still waits, after an answer that nobody heard back about", () => {
  const shown = async () => {
    asked.claimsToAnswer.mockResolvedValueOnce(ok([toAnswer(), toAnswer({ id: "c2" })]));
    const page = draw(() => useToAnswer(true, "t1"));
    await waitFor(() => expect(page.result.current.data).toHaveLength(2));
    return page;
  };

  it("is told by a list that is read again", async () => {
    await shown();
    asked.claimsToAnswer.mockResolvedValue(ok([toAnswer({ id: "c2" })]));
    expect(await act(() => stillToAnswer(queries as never, uid))).toEqual(["c2"]);
  });

  // "Your yes got there" would be a guess.
  it("is not known while the line is dead, nor once their page was left", async () => {
    const page = await shown();
    asked.claimsToAnswer.mockRejectedValue(new Error("Network request failed"));
    expect(await act(() => stillToAnswer(queries as never, uid))).toBeNull();
    page.unmount();
    asked.claimsToAnswer.mockResolvedValue(ok([]));
    expect(await act(() => stillToAnswer(queries as never, uid))).toBeNull();
  });

  // Another team's page lies under this one, and its list says nothing of this team's.
  it("is not known when only another list could be read", async () => {
    await shown();
    asked.claimsToAnswer.mockResolvedValueOnce(ok([]));
    const other = draw(() => useToAnswer(true, "t2"));
    await waitFor(() => expect(other.result.current.data).toEqual([]));
    asked.claimsToAnswer.mockImplementation(async (team: string) => (team === "t2" ? ok([]) : Promise.reject(new Error("Network request failed"))));
    expect(await act(() => stillToAnswer(queries as never, uid))).toBeNull();
  });

  it("is not waited for longer than five seconds", async () => {
    await shown();
    vi.useFakeTimers();
    asked.claimsToAnswer.mockReturnValue(new Promise(() => {}));
    const left = act(() => stillToAnswer(queries as never, uid));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await left).toBeNull();
  });
});

describe("how my own stand", () => {
  it("is not asked while none is open", async () => {
    keep(uid, claim("done"));
    const { result } = draw(() => useMyClaims(true));
    await pause();
    expect(asked.myClaims).not.toHaveBeenCalled();
    expect(result.current.mine).toHaveLength(1);
  });

  it("is asked while one is, and shown from the phone's copy", async () => {
    keep(uid, claim("asked"));
    asked.myClaims.mockResolvedValue(ok([claim("done")]));
    const { result } = draw(() => useMyClaims(true));
    expect(result.current.mine.map((c) => c.state)).toEqual(["asked"]);
    await waitFor(() => expect(result.current.mine.map((c) => c.state)).toEqual(["done"]));
    await pause();
    expect(asked.myClaims).toHaveBeenCalledTimes(1);
  });

  it("is always asked where one looks for them", async () => {
    asked.myClaims.mockResolvedValue(ok([claim("asked")]));
    const { result } = draw(() => useMyClaims(true, true));
    await waitFor(() => expect(result.current.mine).toHaveLength(1));
  });
});

describe("a yes that comes while they wait for it", () => {
  const MINUTE = 60_000;
  const go = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const comeBack = async () => {
    act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
    await go(10);
  };
  /** Said just now, or so long ago; the page is drawn and the server was asked once. */
  const waiting = async ({ since = 0, inFront = true } = {}) => {
    const open = claim("asked", { askedAt: new Date(Date.now() - since).toISOString() });
    keep(uid, open);
    asked.myClaims.mockResolvedValue(ok([open]));
    const page = draw((front: boolean) => useMyClaims(front), inFront);
    await go(10);
    asked.myClaims.mockClear();
    return page;
  };
  beforeEach(() => { vi.useFakeTimers(); });

  it("is seen each time they come back to the app, however soon and however late", async () => {
    await waiting({ since: 60 * MINUTE });
    await comeBack();
    await comeBack();
    expect(asked.myClaims).toHaveBeenCalledTimes(2);
  });

  it("is seen within 20 seconds by who does not leave the page, as the captain may stand beside them", async () => {
    const page = await waiting();
    asked.myClaims.mockResolvedValue(ok([claim("done")]));
    await go(20_000);
    expect(page.result.current.mine.map((c) => c.state)).toEqual(["done"]);
    await go(10 * MINUTE);
    expect(asked.myClaims).toHaveBeenCalledTimes(1);
  });

  it("is looked for three minutes long, each look costs reads", async () => {
    await waiting();
    await go(10 * MINUTE);
    expect(asked.myClaims).toHaveBeenCalledTimes(9);
  });

  it.each([["said long ago", 4 * MINUTE], ["on a phone whose clock is behind", -60 * MINUTE]])("is not looked for by itself when it was %s", async (_, since) => {
    await waiting({ since });
    await go(10 * MINUTE);
    expect(asked.myClaims).not.toHaveBeenCalled();
  });

  it("is looked for by the page in front only, and at once by one that was behind for a while", async () => {
    const page = await waiting({ inFront: false });
    await go(2 * MINUTE);
    await comeBack();
    expect(asked.myClaims).not.toHaveBeenCalled();
    page.rerender(true);
    await go(10);
    expect(asked.myClaims).toHaveBeenCalledTimes(1);
  });

  it("has the figures on the pages read again, once", async () => {
    const figures = vi.fn(async () => 1);
    draw(() => useQuery({ queryKey: ["app", "player", "me"], queryFn: figures, staleTime: Infinity }));
    await waiting();
    expect(figures).toHaveBeenCalledTimes(1);
    asked.myClaims.mockResolvedValue(ok([claim("done")]));
    await comeBack();
    await comeBack();
    expect(figures).toHaveBeenCalledTimes(2);
  });
});

describe("who is called like me", () => {
  it("is asked once a day by itself, and there at once from the phone", async () => {
    asked.findMyself.mockResolvedValue(ok([player()]));
    const first = draw(() => useQuery(calledLikeMe(uid)));
    await waitFor(() => expect(first.result.current.data).toHaveLength(1));
    first.unmount();
    // The app was closed since.
    queries = newQueries();
    expect(draw(() => useQuery(calledLikeMe(uid))).result.current.data).toHaveLength(1);
    await pause();
    expect(asked.findMyself).toHaveBeenCalledTimes(1);

    queries = newQueries();
    keepFound(uid, [player()], Date.now() - 25 * 60 * 60_000);
    asked.findMyself.mockResolvedValue(ok([player(), player({ id: "p2" })]));
    draw(() => useQuery(calledLikeMe(uid)));
    await waitFor(() => expect(keptOf(uid).found).toHaveLength(2));
  });

  it("is there for Home though nobody waited for the answer", async () => {
    let answer = () => {};
    asked.findMyself.mockReturnValue(new Promise((done) => { answer = () => done(ok([player()])); }));
    const late = queries.fetchQuery(calledLikeMe(uid));
    expect(keptOf(uid).foundAt).toBe(0);
    answer();
    await late;
    expect(keptOf(uid).found).toHaveLength(1);
  });

  it("is asked on Home until it is answered, also once one of two has become them and brought a team along", async () => {
    const [a, b] = [player({ id: "p1" }), player({ id: "p2", name: "nils h" })];
    asked.findMyself.mockResolvedValue(ok([a, b]));
    const home = draw<boolean, ReturnType<typeof useWhoIMayBe>>((alone) => useWhoIMayBe(uid, alone), true);
    await waitFor(() => expect(home.result.current).toHaveLength(2));
    act(() => keep(uid, claim("done", { player: a })));
    home.rerender(false);
    expect(home.result.current.map((p) => p.id)).toEqual(["p2"]);
    act(() => notThese(uid, [b]));
    expect(home.result.current).toEqual([]);
    expect(asked.findMyself).toHaveBeenCalledTimes(1);
  });

  it("is not looked for by itself for who is in a team", async () => {
    const home = draw(() => useWhoIMayBe(uid, false));
    await pause();
    expect(home.result.current).toEqual([]);
    expect(asked.findMyself).not.toHaveBeenCalled();
  });

  it("stays unknown when the question failed, to be asked again", async () => {
    asked.findMyself.mockResolvedValue({ data: null, error: "Not now" });
    await expect(queries.fetchQuery(calledLikeMe(uid))).rejects.toThrow("Not now");
    expect(keptOf(uid).foundAt).toBe(0);
  });
});

describe("the names in a squad", () => {
  it("are there for who has not signed in yet", async () => {
    auth.user = null;
    asked.playersWithoutAccount.mockResolvedValue(ok([player()]));
    const { result } = draw(() => useWithoutAccount("t1", true));
    await waitFor(() => expect(result.current.data).toHaveLength(1));
  });
});

describe("an old link to a player", () => {
  it("is asked about only once nobody was found there, signed in or not", async () => {
    auth.user = null;
    asked.whoTheyBecame.mockResolvedValue("me");
    const page = draw(({ gone }: { gone: boolean }) => useWhoTheyBecame("@nils_1", gone), { gone: false });
    await pause();
    expect(asked.whoTheyBecame).not.toHaveBeenCalled();
    page.rerender({ gone: true });
    await waitFor(() => expect(page.result.current.data).toBe("me"));
    expect(asked.whoTheyBecame.mock.calls).toEqual([["@nils_1"]]);
  });

  it("has the wait for the end of a match taken as over, when it has become them", async () => {
    keep(uid, claim("waits"));
    asked.myClaims.mockResolvedValue(ok([claim("waits")]));
    draw(() => useMyClaims(true));
    await waitFor(() => expect(asked.myClaims).toHaveBeenCalledTimes(1));
    await pause();
    // The match ends while they look at that player's page, which is gone then.
    asked.myClaims.mockResolvedValue(ok([claim("done")]));
    asked.whoTheyBecame.mockResolvedValue(uid);
    draw(() => useWhoTheyBecame("p1", true));
    await waitFor(() => expect(keptOf(uid).mine[0]?.state).toBe("done"));
  });

  it("asks nothing more when it has become somebody else", async () => {
    keep(uid, claim("waits"));
    asked.myClaims.mockResolvedValue(ok([claim("waits")]));
    draw(() => useMyClaims(true));
    await waitFor(() => expect(asked.myClaims).toHaveBeenCalledTimes(1));
    asked.whoTheyBecame.mockResolvedValue("somebody");
    const page = draw(() => useWhoTheyBecame("p9", true));
    await waitFor(() => expect(page.result.current.data).toBe("somebody"));
    await pause();
    expect(asked.myClaims).toHaveBeenCalledTimes(1);
  });
});

describe("a player's own link", () => {
  const link = (state: string) => ok({ state, player: player(), from: "Ravi" });

  it("is opened once it is known who opens it, and stays in sight as they sign in", async () => {
    Object.assign(auth, { user: null, loading: true });
    asked.readPlayerLink.mockResolvedValue(link("open"));
    const page = draw(() => useOpenedLink("secret"));
    await pause();
    expect(asked.readPlayerLink).not.toHaveBeenCalled();
    auth.loading = false;
    page.rerender();
    await waitFor(() => expect(page.result.current.data?.link.state).toBe("open"));
    auth.user = { id: uid };
    page.rerender();
    expect(page.result.current.data?.link.state).toBe("open");
    await waitFor(() => expect(asked.readPlayerLink).toHaveBeenCalledTimes(2));
    expect(asked.takePlayerLink).not.toHaveBeenCalled();
  });

  it("says how it stands to who has taken it already, and goes on with it", async () => {
    asked.readPlayerLink.mockResolvedValue(link("yours"));
    asked.takePlayerLink.mockResolvedValue(ok(claim("moving")));
    const { result } = draw(() => useOpenedLink("secret"));
    await waitFor(() => expect(result.current.data?.claim?.state).toBe("moving"));
    expect(keptOf(uid).mine.map((c) => c.id)).toEqual(["c1"]);
  });

  it("hears of the yes that came while they were reminding somebody, and has the figures read again", async () => {
    keep(uid, claim("asked"));
    const figures = vi.fn(async () => 1);
    draw(() => useQuery({ queryKey: ["app", "player", "me"], queryFn: figures }));
    await waitFor(() => expect(figures).toHaveBeenCalledTimes(1));
    asked.readPlayerLink.mockResolvedValue(link("yours"));
    asked.takePlayerLink.mockResolvedValue(ok(claim("done")));
    draw(() => useOpenedLink("secret"));
    await waitFor(() => expect(keptOf(uid).mine.map((c) => c.state)).toEqual(["done"]));
    await waitFor(() => expect(figures).toHaveBeenCalledTimes(2));
  });

  it("counts for more than a no from before it was sent", async () => {
    keep(uid, claim("refused"));
    asked.readPlayerLink.mockResolvedValue(link("open"));
    draw(() => useOpenedLink("secret"));
    await waitFor(() => expect(keptOf(uid).mine).toEqual([]));
  });

  it("does not make news of what was over and read long ago", async () => {
    asked.readPlayerLink.mockResolvedValue(link("yours"));
    asked.takePlayerLink.mockResolvedValue(ok(claim("done")));
    const { result } = draw(() => useOpenedLink("secret"));
    await waitFor(() => expect(result.current.data?.claim?.state).toBe("done"));
    expect(keptOf(uid).mine).toEqual([]);
  });

  // The error log is told the first part of a key, and never a secret.
  it("keeps its secret out of the first part of what is asked for", async () => {
    asked.readPlayerLink.mockResolvedValue(link("open"));
    draw(() => useOpenedLink("secret"));
    await waitFor(() => expect(queries.getQueryCache().getAll()[0]?.state.data).toBeDefined());
    const [area, page] = queries.getQueryCache().getAll()[0]!.queryKey;
    expect([area, page]).toEqual(["player-link", uid]);
  });
});
