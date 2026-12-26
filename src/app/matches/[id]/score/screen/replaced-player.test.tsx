/**
 * A player recorded by mistake is replaced while the scoring screen is open:
 * the phone app keeps it under Replace a player, and another scorer may do it
 * from their phone. So with a name that is corrected. The real screen, engine
 * and reads, and the live document as the engine writes it. Only the network
 * is made up.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { readAgain, type Phone } from "../../../../../../mobile/src/sending/send-waiting";

/** Each test its own match: the live document is followed for a while after a screen has closed. */
const here = vi.hoisted(() => ({ id: "" }));
const server = vi.hoisted(() => ({ client: null as unknown, read: null as unknown as (table: string, id: string) => Promise<unknown> }));
const watches = vi.hoisted(() => [] as Array<{ table: string; id: string; next: (doc: unknown) => void; status?: (s: string) => void }>);

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { useParams: () => here, useRouter: () => router };
});
vi.mock("~/lib/auth", () => {
  const signedIn = { user: { id: "admin-user" }, loading: false };
  return { useAuth: () => signedIn };
});
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => server.client }));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}), createClient: () => server.client }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, id: string, on: { next: (doc: unknown) => void; status?: (s: string) => void }) => {
    watches.push({ table, id, ...on });
    return () => undefined;
  },
  readDoc: (_db: unknown, table: string, id: string) => server.read(table, id),
}));
vi.mock("~/lib/push/notify", async (real) => ({ ...(await real<object>()), notifyFollowersAfter: vi.fn() }));
vi.mock("~/lib/report-error", () => ({ reportClientError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

import { toast } from "sonner";
import { replayActions } from "~/app/api/scoring/replay/dispatch";
import { correctPlayerName, createPlayerQuick } from "~/app/teams/actions";
import { setMatchClub } from "~/app/matches/club";
import { removeReplacedPlayer, replacePlayerInMatch } from "~/app/matches/mutations";
import { getScoringState } from "~/app/matches/queries";
import { ADMIN, syntheticTables } from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver, type Stage2Side } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import { heldBall } from "~/lib/held-ball";
import { LIVE_REFETCH_DELAY_MS } from "~/lib/hooks/useLiveState";
import { getConfirmedState } from "~/lib/offline-match-cache";
import { getDeadLetterActions, getPendingActions } from "~/lib/offline-queue";
import type { ReplayBatch } from "~/lib/scoring-replay/protocol";
import { useScoringScreen } from "./use-scoring-screen";

type Screen = { current: ReturnType<typeof useScoringScreen> };
let side: Stage2Side;
let M: string;
let match = 0;
/** Lets the server answer what the phone sent meanwhile (null: it answers at once). */
let answer: (() => void) | null;
let slow = false;

/** Alpha (a1 to a11) bat first against Bravo (b1 to b11). Nobody has ever signed in as a1. */
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  vi.clearAllMocks();
  // The replay route takes no other ids.
  M = here.id = `1523c4af-11e9-40bb-90f3-${String((match += 1)).padStart(12, "0")}`;
  const tables = syntheticTables({ created_at: "2026-10-01T10:00:00.000Z", overs_per_innings: 5 });
  tables.users!.find((u) => u.id === "a1")!.is_placeholder = true;
  side = stage2Driver(JSON.parse(JSON.stringify(tables).split('"M"').join(`"${M}"`)), true);
  server.read = (table, id) => side.ds.getById(table, id);
  server.client = serverClientFor({
    ds: side.ds,
    db: null,
    getUser: async () => ({ id: ADMIN, email: null, phone: null, user_metadata: {} }) as never,
  });
  slow = false;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (slow) await new Promise<void>((done) => (answer = done));
    const { matchId, actions } = JSON.parse(String(init.body)) as ReplayBatch;
    return Response.json({ v: 1, ...(await replayActions(server.client as ServerClient, matchId, actions)) });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function doing<T>(work: () => Promise<T>): Promise<T> {
  let out!: T;
  await act(async () => void (out = await work()));
  return out;
}
/** What the listener brings, and the screen's answer to it. */
const heard = () =>
  doing(async () => {
    const doc = await side.ds.getById("live_state", M);
    for (const w of watches.filter((w) => w.table === "live_state" && w.id === M)) {
      w.next(structuredClone(doc));
      w.status?.("connected");
    }
    await vi.advanceTimersByTimeAsync(LIVE_REFETCH_DELAY_MS + 200);
  });
async function mount(): Promise<Screen> {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useScoringScreen(), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}
async function open(): Promise<Screen> {
  const r = await mount();
  await heard();
  return r;
}
const saved = async () => {
  await waitFor(() => expect(getPendingActions(M)).toHaveLength(0));
  await heard();
};
const bat = async (r: Screen, a: string, b: string) => {
  await doing(() => r.current.handleConfirmBatsmen(a, b));
  await saved();
};
const bowl = async (r: Screen, id: string) => {
  await doing(() => r.current.handleConfirmBowler(id));
  await saved();
};
const ball = async (r: Screen, runs: number) => {
  await doing(() => r.current.onScore(runs));
  await saved();
};
/** `out` is caught by `by`, and `next` comes in. */
const caught = async (r: Screen, out: string, by: string, next: string, stays: string) => {
  act(() => {
    r.current.setDismissalType("caught");
    r.current.setDismissedPlayerId(out);
    r.current.setFielderId(by);
  });
  await doing(() => r.current.onWicketConfirm());
  await saved();
  await bat(r, next, stays);
};
/** What the phone app does as soon as somebody is replaced, with its own way to read (`sending/background.ts`). */
const told = () =>
  doing(() =>
    readAgain(M, {
      read: async (id) => {
        const { data, base = null } = (await getScoringState(id)) as { data: unknown; base?: unknown };
        return { snapshot: data, base };
      },
    } as Phone),
  );
/** As the page Replace a player does it. */
const replace = async (from: string, to: string) => {
  expect(await doing(() => replacePlayerInMatch(M, from, to))).toMatchObject({ success: true });
  await heard();
};

const crease = ({ current: s }: Screen) => [s.strikerId, s.nonStrikerId, s.currentBowlerId];
const card = ({ current: s }: Screen) => {
  const inn = s.match!.innings![0]!;
  return {
    batting: inn.batting_performances!.map((b) => [b.user?.full_name, b.runs_scored]),
    bowling: inn.bowling_performances!.map((b) => [b.user?.full_name, b.runs_conceded]),
  };
};
const fielders = ({ current: s }: Screen) => s.match!.innings![0]!.fall_of_wickets!.map((f) => f.fielder_id);
const ids = (players: { user_id: string }[]) => players.map((p) => p.user_id);

/** Alpha's openers are in, four runs on the board. */
async function begun() {
  const r = await open();
  await bat(r, "a1", "a2");
  await bowl(r, "b1");
  await ball(r, 4);
  return r;
}

describe("the scoring screen while a player is replaced", () => {
  it("shows the right batter at the crease, and scores on with them", async () => {
    const r = await begun();
    await replace("a1", "a5");
    expect(crease(r)).toEqual(["a5", "a2", "b1"]);
    expect(card(r).batting).toEqual([["Player A5", 4], ["Player A2", 0]]);
    await ball(r, 2);
    expect(card(r).batting).toEqual([["Player A5", 6], ["Player A2", 0]]);
    expect(getDeadLetterActions(M)).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("is not asked about when they are another team's, with matches of their own: nobody here could put the two together", async () => {
    await begun();
    const replaced = async (from: string, to: string) => (await doing(() => replacePlayerInMatch(M, from, to))).leftover;
    await side.ds.insert("player_matches", ["a1", "a5"].map((id) => ({ id: `before_${id}`, match_id: "before", user_id: id })));
    await side.ds.update("users", "a5", { is_placeholder: true });
    expect(await replaced("a1", "a5")).toEqual({ otherMatches: 1 });
    await side.ds.insert("teams", [{ id: "TC", name: "Charlie", created_by: "else" }]);
    await side.ds.insert("team_players", [{ id: "home", team_id: "TC", user_id: "a5" }]);
    await side.ds.update("users", "a5", { home_ids: ["TC"] });
    expect(await replaced("a5", "a6")).toBeNull();
  });

  // The live news comes a moment later, and the next ball may be quicker.
  it("has read it when the page that replaced them closes, in the phone app", async () => {
    const r = await begun();
    expect(await doing(() => replacePlayerInMatch(M, "a1", "a5"))).toMatchObject({ success: true });
    await told();
    expect(crease(r)).toEqual(["a5", "a2", "b1"]);
    await ball(r, 2);
    expect(card(r).batting).toEqual([["Player A5", 6], ["Player A2", 0]]);
    expect(getDeadLetterActions(M)).toEqual([]);
  });

  // From "⋯" on the match's page. Every ball until the signal is back would name the wrong one, and be refused.
  it("names the right one, too, when it was closed and opens without a signal, in the phone app", async () => {
    await begun();
    cleanup();
    expect(await replacePlayerInMatch(M, "a1", "a5")).toMatchObject({ success: true });
    await told();
    await vi.waitFor(async () => expect(await getConfirmedState(M)).toMatchObject({ snapshot: { strikerId: "a5" } }));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.client = new Promise(() => undefined);
    const r = await mount();
    expect(toast.info).toHaveBeenCalledWith("Offline: showing the score saved on this device");
    expect(crease(r)).toEqual(["a5", "a2", "b1"]);
  });

  it("shows the right bowler, who bowls the over to its end", async () => {
    const r = await begun();
    await replace("b1", "b7");
    expect(crease(r)).toEqual(["a1", "a2", "b7"]);
    expect(card(r).bowling).toEqual([["Player B7", 4]]);
    await ball(r, 1);
    expect(card(r).bowling).toEqual([["Player B7", 5]]);
    expect(getDeadLetterActions(M)).toEqual([]);
  });

  it("knows somebody who came into the squad for it, by name and in the lists", async () => {
    const r = await begun();
    const asif = (await doing(() => createPlayerQuick("TA", "Asif", M))).data!.user_id;
    await replace("a1", asif);
    expect(crease(r)).toEqual([asif, "a2", "b1"]);
    expect(card(r).batting[0]).toEqual(["Asif", 4]);
    await waitFor(() => expect(ids(r.current.battingTeamPlayers)).toContain(asif));
    await ball(r, 1);
    expect(getDeadLetterActions(M)).toEqual([]);
  });

  it("offers nobody any more who left the squad after it", async () => {
    const r = await begun();
    await replace("a1", "a5");
    expect(ids(r.current.battingTeamPlayers)).toContain("a1");
    // A team's own player is not for any scorer of a match to take away.
    expect(await doing(() => removeReplacedPlayer(M, "TA", "a1"))).toEqual({
      success: false,
      error: "Only an admin of this team, or whoever added them, can take them off the squad",
    });
    await side.ds.update("teams", "TA", { created_by: ADMIN });
    expect(await doing(() => removeReplacedPlayer(M, "TA", "a1"))).toEqual({ success: true, error: null });
    await heard();
    await waitFor(() => expect(ids(r.current.battingTeamPlayers)).not.toContain("a1"));
  });

  /** Undo with no answer yet, then with one: the crease and the card both times. */
  const undone = async (r: Screen) => {
    slow = true;
    await doing(() => r.current.handleUndo());
    const atOnce = [crease(r), card(r), fielders(r)];
    slow = false;
    answer!();
    await saved();
    expect([crease(r), card(r), fielders(r)]).toEqual(atOnce);
    return atOnce;
  };

  it("undoes the balls before it, and never shows the wrong player again", async () => {
    const r = await begun();
    await ball(r, 1);
    await caught(r, "a2", "b3", "a3", "a1");
    await ball(r, 2);
    for (const [from, to] of [["a1", "a5"], ["b1", "b7"], ["b3", "b8"]] as const) await replace(from, to);
    for (let i = 0; i < 4; i += 1) expect(JSON.stringify(await undone(r))).not.toMatch(/"(a1|b1|b3)"/);
  });

  it.each([
    ["the catcher", "b3", "b8"],
    ["a batter who has not faced a ball", "a3", "a6"],
  ])("undoes a ball at once with the right names when only %s was replaced", async (_who, from, to) => {
    const r = await begun();
    await ball(r, 1);
    await caught(r, "a2", "b3", "a1", "a3");
    await ball(r, 2);
    await ball(r, 4);
    await replace(from, to);
    const shown = JSON.stringify(await undone(r));
    expect(shown).toContain(`"${to}"`);
    expect(shown).not.toContain(`"${from}"`);
  });

  it("does not offer to put a ball back that names the wrong player", async () => {
    const r = await begun();
    await doing(() => r.current.handleUndo());
    await saved();
    expect(r.current.undoNotice?.canRedo).toBe(true);
    await replace("a1", "a5");
    expect(r.current.undoNotice).toBeNull();
    await ball(r, 4);
    expect(card(r).batting).toEqual([["Player A5", 4], ["Player A2", 0]]);
  });

  it("shows the right player of the match after the match", async () => {
    const r = await begun();
    await side.ds.update("matches", M, { player_of_the_match_id: "a1" });
    await doing(() => r.current.syncFromDb());
    expect(r.current.match?.player_of_the_match_id).toBe("a1");
    await replace("a1", "a5");
    expect(r.current.match?.player_of_the_match_id).toBe("a5");
  });
});

describe("the scoring screen while a name is corrected", () => {
  /** As the app's Squads do it: the server first, then the squads as it has them now. */
  const correct = async (r: Screen, id: string, name: string) => {
    expect(await doing(() => correctPlayerName("TA", id, name))).toEqual({ error: null, name });
    await doing(() => r.current.refreshSquads());
  };
  const board = ({ current: s }: Screen) => [s.strikerDisplay?.name, s.strikerDisplay?.runs, s.nonStrikerDisplay?.name];
  const listed = (r: Screen, id: string) => r.current.battingTeamPlayers.find((p) => p.user_id === id)?.user?.full_name;
  beforeEach(() => side.ds.update("teams", "TA", { created_by: ADMIN }));

  it("says the new name at once, on the board and in the lists, and with the next ball", async () => {
    const r = await begun();
    await correct(r, "a1", "Asha Rao");
    expect(board(r)).toEqual(["Asha Rao", 4, "Player A2"]);
    expect(listed(r, "a1")).toBe("Asha Rao");
    // On the card, which the app shows on the match's page, with the live news.
    await heard();
    expect(card(r).batting).toEqual([["Asha Rao", 4], ["Player A2", 0]]);
    await ball(r, 2);
    expect(board(r)).toEqual(["Asha Rao", 6, "Player A2"]);
    expect(card(r).batting).toEqual([["Asha Rao", 6], ["Player A2", 0]]);
  });

  it("keeps a ball that waits meanwhile, and sends it", async () => {
    const r = await begun();
    slow = true;
    await doing(() => r.current.onScore(2));
    expect(getPendingActions(M)).toHaveLength(1);
    await correct(r, "a1", "Asha Rao");
    expect(board(r)).toEqual(["Asha Rao", 6, "Player A2"]);
    expect(getPendingActions(M)).toHaveLength(1);
    slow = false;
    answer!();
    await saved();
    await ball(r, 1);
    expect(card(r).batting).toEqual([["Asha Rao", 7], ["Player A2", 0]]);
    expect(getDeadLetterActions(M)).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows it to the other scorer too, whose screen is open", async () => {
    const r = await begun();
    expect(await doing(() => correctPlayerName("TA", "a1", "Asha Rao"))).toMatchObject({ error: null });
    await heard();
    await waitFor(() => expect(board(r)).toEqual(["Asha Rao", 4, "Player A2"]));
    expect(card(r).batting).toEqual([["Asha Rao", 4], ["Player A2", 0]]);
  });
});

describe("the scoring screen at the end of an over", () => {
  it("does not ask who bowls next over the question where its last ball went", async () => {
    const r = await begun();
    for (let i = 0; i < 4; i += 1) await ball(r, 0);
    await doing(() => r.current.onScore(4, undefined, undefined, true));
    expect(heldBall(M)).not.toBeNull();
    expect(r.current).toMatchObject({ isOverComplete: true, showSelectBowler: false });
    // Asked nothing, as on the site: at once.
    await doing(() => r.current.handleUndo());
    await doing(() => r.current.onScore(4));
    expect(r.current).toMatchObject({ isOverComplete: true, showSelectBowler: true });
    act(() => r.current.setShowSelectBowler(false));
  });
});

describe("the scoring screen while the match itself is changed", () => {
  it("knows the club it was put into, so that nobody is asked about it again", async () => {
    await side.ds.update("matches", M, { tournament_id: null });
    await side.ds.insert("clubs", [{ id: "TC", name: "Tigers CC", owner_id: ADMIN }] as never);
    const r = await begun();
    expect(r.current.match!.club_id ?? null).toBeNull();
    expect(await doing(() => setMatchClub(M, "TC", "team1"))).toEqual({ error: null });
    await heard();
    expect(r.current.match!.club_id).toBe("TC");
    await ball(r, 1);
    expect(r.current.match!.club_id).toBe("TC");
  });
});
