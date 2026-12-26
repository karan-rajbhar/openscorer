// @vitest-environment node
import { useState, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { PlayerClaim } from "~/lib/squad-claims";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `rain-sheet.test.tsx`: `@/` is not known here, and a phone's parts are plain elements. What asks and what saves is the app's own.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");

const said: string[] = [];
/** The squad as the server has it, who of it has no account, and whether its answers arrive. */
let squad: Record<string, string>;
let claims: Record<string, PlayerClaim>;
/** Of these, who is another team's. */
let guests: Record<string, { id: string; name: string }>;
let line: "up" | "down";
let asked: string[];

const APP = "../../../mobile";
const own: Record<string, unknown> = {
  toast: { success: (words: string) => void said.push(words), error: (words: string) => void said.push(words) },
  useKeyboardUp: () => false,
  joining: () => undefined,
  Swipe: ({ children }: { children: ReactNode }) => children,
  PlayerPicker: ({ rows, onOpen }: { rows: { id: string; name: string }[]; onOpen?: (id: string) => void }) => rows.map((r) => <button type="button" key={r.id} data-testid={`open-${r.id}`} disabled={!onOpen} onClick={() => onOpen?.(r.id)}>{r.name}</button>),
  useSendLink: () => ({ sending: false, note: null }),
  useAuth: () => ({ user: { id: "me" }, loading: false }),
  callAction: () => async () => ({ manages: true, claims: { ...claims }, guests: { ...guests } }),
  correctPlayerName: async (team: string, id: string, name: string) => {
    asked.push(`${team} ${id} ${name}`);
    if (line === "down") throw new TypeError("Network request failed");
    if (name === "Bela Iyer") return { error: "You have added a lot of players today. Try again tomorrow." };
    squad[id] = name;
    return { error: null, name };
  },
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["button", "card", "choices", "field", "go", "list", "sheet", "swipe", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["bridge/call-action", "claims/answer", "scoring/ask", "scoring/player-picker", "teams/add-players", "teams/delete-team", "teams/merge-player", "teams/squad-picture", "teams/team-menu"].map((name) => `${APP}/src/${name}`),
  "@/bridge/env", "@/bridge/toast", "@/claims/answer", "@/claims/use-send-link", "@/matches/replace", "@/reports/report-view",
  "~/app/teams/actions", "~/lib/auth", "~/lib/firebase/client",
]) vi.doMock(file, () => all);
for (const file of ["data/list-query", "data/team", "data/use-act", "teams/name-form"]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
vi.doMock(`${APP}/src/data/use-sending`, () => ({ useSending: () => ({ busy: null, there: { current: true }, once: (_what: string, work: () => unknown) => work() }) }));
vi.doMock(`${APP}/src/data/pages`, () => ({ read: vi.fn() }));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
const { SquadSheet } = (await import(`${APP}/src/scoring/squad-sheet` as string)) as { SquadSheet: ComponentType<{ s: object }> };
const { TeamSheet } = (await import(`${APP}/src/teams/team-sheet` as string)) as { TeamSheet: ComponentType<Record<string, unknown>> };

beforeEach(() => {
  said.length = 0;
  asked = [];
  line = "up";
  squad = { p1: "Asah Rao", p2: "Dev Patel" };
  claims = { p1: { state: "placeholder" } };
  guests = {};
});
afterEach(cleanup);

const people = () => Object.entries(squad).map(([id, name]) => ({ id: `row-${id}`, user_id: id, role_in_team: null, user: { id, full_name: name } }));
/** Does it, and waits until what was asked for by it is there. */
const then = async <T,>(work: () => T): Promise<T> => {
  const made = await act(async () => work());
  await act(() => new Promise((go) => setTimeout(go, 5)));
  return made;
};
/** Whatever it holds, with fingers on it. */
function handsOn(page: ReturnType<typeof render>) {
  const find = (id: string) => page.queryByTestId(id);
  return {
    find,
    tap: (id: string) => then(() => fireEvent.click(page.queryByTestId(id) ?? page.getByText(id))),
    type: (name: string) => then(() => fireEvent.input(page.getByTestId("player-name"), { target: { value: name } })),
    typed: () => (find("player-name") as HTMLInputElement | null)?.value,
    ready: () => !(find("save-name") as HTMLButtonElement).disabled,
    text: () => page.container.textContent,
  };
}

describe("a misspelt name, in the scorer's Squads", () => {
  /** The scoring page: its squads as last read. */
  function Page({ offline = false }) {
    const [battingSquad, read] = useState(people);
    const s = {
      showAddPlayerDialog: true, isOffline: offline, matchId: "m1",
      battingTeam: { id: "ta", name: "Lions" }, battingSquad, battingSide: {},
      bowlingTeam: { id: "tb", name: "Tigers" }, bowlingSquad: [], fieldingSide: {},
      squadActiveIds: new Set(["p1"]), squadUsedIds: new Map(), dismissedPlayerIds: new Set(),
      refreshSquads: async () => read(people()),
    };
    return <SquadSheet s={s} />;
  }
  const open = async () => {
    // As the app has it.
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
    const drawn = (offline = false) => <QueryClientProvider client={client}><Page offline={offline} /></QueryClientProvider>;
    const page = await then(() => render(drawn()));
    return { ...handsOn(page), client, signal: (on: boolean) => then(() => page.rerender(drawn(!on))) };
  };

  it("is there whole to put right, and the list says the new one", async () => {
    const { tap, type, typed, ready, find, text } = await open();
    await tap("open-p1");
    await tap("correct-name");
    expect(typed()).toBe("Asah Rao");
    // Nothing is sent for a name that is as it was.
    expect(ready()).toBe(false);
    await type("Asah  Rao ");
    expect(ready()).toBe(false);
    await type("Asha Rao");
    await tap("save-name");
    expect(asked).toEqual(["ta p1 Asha Rao"]);
    expect(said).toEqual(["Asah Rao is now Asha Rao"]);
    expect(find("open-p1")!.textContent).toBe("Asha Rao");
    expect(text()).not.toContain("Asah");
  });

  it("stays as typed when there is no answer, and says so", async () => {
    const { tap, type, typed, find } = await open();
    await tap("open-p1");
    await tap("correct-name");
    await type("Asha Rao");
    line = "down";
    await tap("save-name");
    expect(said).toEqual(["No connection: nothing was saved. Try again."]);
    expect(typed()).toBe("Asha Rao");
    line = "up";
    await tap("save-name");
    expect(said[1]).toBe("Asah Rao is now Asha Rao");
    expect(find("open-p1")!.textContent).toBe("Asha Rao");
  });

  it("waits for a signal, with what was typed", async () => {
    const { tap, type, typed, ready, signal, find } = await open();
    await tap("open-p1");
    await tap("correct-name");
    await type("Asha Rao");
    await signal(false);
    expect([ready(), find("save-name")!.textContent, typed()]).toEqual([false, "Needs a signal: try again later", "Asha Rao"]);
    await signal(true);
    expect(ready()).toBe(true);
    // Thought better of it.
    await tap("Keep it as it is");
    expect(find("player-name")).toBeNull();
    await signal(false);
    expect((find("correct-name") as HTMLButtonElement).disabled).toBe(true);
  });

  it("is another team's to put right for a player of theirs, and it says so", async () => {
    guests = { p1: { id: "t9", name: "Sunday Eleven" } };
    const { tap, find } = await open();
    await tap("open-p1");
    expect(find("role-captain")).not.toBeNull();
    expect(find("correct-name")).toBeNull();
    expect(find("from-team")!.textContent).toBe("From Sunday Eleven. Only that team can correct the name.");
  });

  it("is only for who has no account, also for somebody added a moment ago", async () => {
    const { tap, find, client } = await open();
    await tap("open-p2");
    expect(find("role-captain")).not.toBeNull();
    expect(find("correct-name")).toBeNull();
    await tap("pull-down");
    // Added since who has no account was asked: it is asked again, and only for them.
    claims = { ...claims, p2: { state: "placeholder" } };
    const asks = () => client.getQueryCache().getAll()[0]!.state.dataUpdateCount;
    const before = asks();
    await tap("open-p2");
    expect(find("correct-name")).not.toBeNull();
    expect(asks()).toBe(before + 1);
    await tap("pull-down");
    await tap("open-p1");
    expect(asks()).toBe(before + 1);
  });
});

describe("a misspelt name, on the team's page", () => {
  const open = async (player: string) => {
    const views: object[] = [];
    let closed = 0;
    const client = new QueryClient();
    const d = { team: { id: "ta", name: "Lions" }, squad: people() };
    const at = (view: object) => <QueryClientProvider client={client}><TeamSheet open d={d} viewer={{ manages: true, claims, guests }} view={view} onView={(v: object) => views.push(v)} onClose={() => { closed += 1; }} /></QueryClientProvider>;
    const page = await then(() => render(at({ at: "player", player: d.squad.find((p) => p.user_id === player) })));
    return { ...handsOn(page), next: () => then(() => page.rerender(at(views.at(-1)!))), closed: () => closed };
  };

  it("is put right in its sheet, which then goes", async () => {
    const { tap, next, type, typed, text, closed } = await open("p1");
    await tap("correct-name");
    await next();
    expect(text()).toContain("Correct the name Asah Rao");
    expect(typed()).toBe("Asah Rao");
    await type("Bela Iyer");
    await tap("save-name");
    // Refused: it stays, and says why.
    expect([closed(), typed(), said]).toEqual([0, "Bela Iyer", ["You have added a lot of players today. Try again tomorrow."]]);
    await type("Asha Rao 98765 43210");
    await tap("save-name");
    expect([closed(), asked.at(-1), said.at(-1)]).toEqual([1, "ta p1 Asha Rao", "Asah Rao is now Asha Rao"]);
  });

  it("is another team's to put right for a player of theirs, like all that says who they are", async () => {
    guests = { p1: { id: "t9", name: "Sunday Eleven" } };
    const { find } = await open("p1");
    expect(find("from-team")!.textContent).toMatch(/^From Sunday Eleven *Only that team can correct the name/);
    expect(["send-link", "claim", "correct-name", "merge", "remove-player"].filter(find)).toEqual(["remove-player"]);
  });

  it("is theirs to put right once they have an account", async () => {
    const { find } = await open("p2");
    expect(find("remove-player")).not.toBeNull();
    expect(find("correct-name")).toBeNull();
  });

  it("says at once what is wrong with one", async () => {
    const { tap, next, type, ready, text } = await open("p1");
    await tap("correct-name");
    await next();
    expect(text()).toContain("Squads and scorecards show the new one");
    await type("A");
    expect(text()).toContain("Enter at least 2 characters");
    expect(ready()).toBe(false);
  });
});
