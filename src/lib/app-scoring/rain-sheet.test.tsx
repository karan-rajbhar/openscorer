// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { MatchesRow } from "~/lib/firebase/types";
import type { Match } from "~/lib/match-types";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `squad-sheet.test.tsx`: `@/` is not known here, and a phone's parts are plain elements. The match is the real engine's.
await builtinEnvironments.jsdom.setup(globalThis, {});
vi.doMock("server-only", () => ({}));
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { useState } = await import("react");
const { friendlyError } = await import("~/app/matches/errors");
const { GoldenReplay, SYNTHETIC_ROSTERS, syntheticTables } = await import("~/lib/firebase/scoring/__fixtures__/golden");
const { stage2Driver } = await import("~/lib/firebase/scoring/__fixtures__/stage2");
const { endByPar } = await import("~/lib/firebase/rpc/scoring");
type Basis = Parameters<typeof endByPar>[0]["basis"];

const said: string[] = [];
let balls: "sent" | "waiting" | "refused";
/** What the server does with it, and whether its answer comes back. */
let end: (par: number, basis: Basis) => Promise<unknown>;
let lost: boolean;

const APP = "../../../mobile";
const own: Record<string, unknown> = {
  toast: { success: (words: string) => void said.push(words), error: (words: string) => void said.push(words) },
  Segmented: ({ items, onChange }: { items: { value: string; label: string }[]; onChange: (v: string) => void }) => items.map((i) => <button type="button" key={i.value} onClick={() => onChange(i.value)}>{i.label}</button>),
  oversSaid: (overs: string) => `${overs} overs`,
  sendBallsFirst: async () => balls,
  endMatchByPar: async (_id: string, par: number, basis: Basis) => {
    const answer = await end(par, basis).then(() => ({ error: null }), (err: Error) => ({ error: friendlyError(err.message) }));
    if (lost) throw new Error("Network request failed");
    return answer;
  },
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "field", "list", "sheet", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/toast", "@/matches/match-words", "@/sending/background", `${APP}/src/scoring/stepper`, "~/app/matches/mutations",
]) vi.doMock(file, () => all);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
const { RainSheet } = (await import(`${APP}/src/scoring/rain-sheet` as string)) as { RainSheet: ComponentType<{ s: object; over?: boolean; onClose: () => void }> };

/** 40 in 5 overs, then 12 for none after 2: the par is 15. */
async function rainedOff(changed: Partial<MatchesRow> = {}) {
  const side = stage2Driver(syntheticTables({ overs_per_innings: 5 }));
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  const bowl = async (n: number, runs: number) => { for (let i = 0; i < n; i += 1) await replay.step({ kind: "ball", ball: { runs } }); };
  await bowl(10, 0);
  await bowl(20, 2);
  await bowl(12, 1);
  await side.ds.update("matches", "M", changed);
  const read = () => ({
    ...side.ds.all("matches").find((m) => m.id === "M"),
    team1: { id: "TA", name: "Alpha" }, team2: { id: "TB", name: "Bravo" },
    innings: structuredClone(side.ds.all("innings")),
  }) as unknown as Match;
  end = (par, basis) => endByPar({ ...side.ctx, basis }, "M", par);
  let closed = 0;
  let target = 0;
  /** The scoring page: what it knows of the match, until it reads it again. */
  function Page({ offline = false }) {
    const [match, setMatch] = useState(read);
    const s = { match, matchId: "M", isOffline: offline, currentInnings: match.innings?.[1], syncFromDb: async () => { setMatch(read()); return true; }, setShowReviseTargetDialog: () => { target += 1; } };
    return <QueryClientProvider client={client}><RainSheet s={s} onClose={() => { closed += 1; }} /></QueryClientProvider>;
  }
  const client = new QueryClient();
  const page = render(<Page />);
  const tap = (name: string) => act(async () => { fireEvent.click(page.queryByTestId(name) ?? page.getByText(name)); });
  return { bowl, read, tap, page, Page, text: () => page.container.textContent, closed: () => closed, target: () => target };
}

beforeEach(() => { said.length = 0; balls = "sent"; lost = false; });
afterEach(cleanup);

describe("rain stops the chase for good, in the app", () => {
  it("says who has won, asks once, and ends the match as it said", async () => {
    const { tap, text, read, closed } = await rainedOff();
    expect(text()).toContain("If play does not go on, more than 15 wins and 15 is a tie.");
    await tap("No more play today");
    expect(text()).toContain("Alpha made 40. Bravo are 12/0 after 2.0 overs.");
    expect(text()).toContain("Alpha win by 3 runs");
    expect(text()).toContain("Bravo had to be at 15 by now. They are at 12.");
    expect(text()).toContain("Only 2.0 overs of the chase were bowled.");
    await tap("end-by-par");
    expect(read().status).toBe("live");
    expect(text()).toContain("End it now?");
    expect(text()).toContain("Alpha win by 3 runs");
    // Thought better of it.
    await tap("Not now");
    expect(text()).not.toContain("End it now?");
    await tap("end-by-par");
    await tap("End it");
    expect(read()).toMatchObject({ status: "completed", result_description: "Alpha won by 3 runs (revised target)" });
    expect(closed()).toBe(1);
    expect(said).toEqual([]);
  });

  it("shows who wins now when another phone scored meanwhile, and ends nothing", async () => {
    const { bowl, tap, text, read, closed } = await rainedOff();
    await tap("No more play today");
    await tap("end-by-par");
    await bowl(1, 4);
    await tap("End it");
    expect(said).toEqual(["The score has changed since. Look at who wins now before you end the match."]);
    expect(read().status).toBe("live");
    expect(closed()).toBe(0);
    expect(text()).toContain("Bravo are 16/0 after 2.1 overs.");
    expect(text()).toContain("A tie");
    await tap("end-by-par");
    await tap("End it");
    expect(read()).toMatchObject({ status: "completed", result_type: "tie" });
  });

  it("ends nothing while balls wait on the phone", async () => {
    const { tap, text, read, closed } = await rainedOff();
    balls = "waiting";
    await tap("No more play today");
    await tap("end-by-par");
    await tap("End it");
    expect(said).toEqual(["The last balls are not sent yet. Try again when there is a signal."]);
    expect(read().status).toBe("live");
    expect(closed()).toBe(0);
    expect(text()).toContain("Alpha win by 3 runs");
  });

  it("can be sent again when the answer was lost, and is done once", async () => {
    const { tap, read, closed } = await rainedOff();
    lost = true;
    await tap("No more play today");
    await tap("end-by-par");
    await tap("End it");
    expect(said).toEqual(["No answer came. Look whether the match is over, and try again if not."]);
    expect(closed()).toBe(0);
    // The page had it over by then, and takes the sheet away itself (`score.tsx`).
    expect(read().status).toBe("completed");
  });

  it("needs a signal, and says so before it is asked", async () => {
    const { page, Page, tap } = await rainedOff();
    page.rerender(<Page offline />);
    await tap("No more play today");
    expect(page.getByTestId("end-by-par")).toHaveProperty("disabled", true);
    expect(page.getByTestId("end-by-par").textContent).toBe("Needs a signal: try again later");
  });

  it("leads to the target by hand when the chase was changed before", async () => {
    const { tap, text, target, closed } = await rainedOff({ dls_revision: { innings_number: 2, target_runs: 30, overs: 4 } });
    // The par of one stop is a wrong one for the second.
    expect(text()).toContain("For a second stop, work it out by hand");
    expect(text()).not.toContain("is a tie");
    await tap("No more play today");
    expect(text()).toContain("The target or the overs were changed already, and this sum is for one stop only.");
    await tap("by-hand");
    expect([target(), closed()]).toEqual([1, 1]);
  });
});
