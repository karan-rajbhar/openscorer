// @vitest-environment node
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { InviteMatch } from "~/lib/invite-message";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx`: the app's sheet needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

const RAVI = "ravi@example.com";
const out: string[] = [];
const asked: string[] = [];
let online = true;
const says = (list: string[], what: string) => (...of: string[]) => { list.push([what, ...of].join(" ")); return Promise.resolve({ data: [], error: null }); };
Object.assign(parts, {
  useQuery: ({ queryFn }: { queryFn: () => unknown }) => {
    void queryFn();
    return { data: [{ id: "i1", email: RAVI, created_at: "2026-12-20T10:00:00Z" }, { id: "i2", email: "noor@example.com" }] };
  },
  useAct: () => ({ act: (ask: () => Promise<unknown>) => ask(), busy: false }),
  useAuth: () => ({ user: { user_metadata: { full_name: "Asha Rao" } } }),
  useOnline: () => online,
  useStreamers: () => ({ data: [{ id: "s1", full_name: "Mira Sen" }] }),
  useFoundPeople: () => ({}),
  getInvitedScorers: says(asked, "scorers of"),
  getInvitedStreamers: says(asked, "streamers of"),
  takeScorerInviteBack: says(out, "no scorer:"),
  takeStreamerInviteBack: says(out, "no streamer:"),
  Share: { share: ({ message }: { message: string }) => { out.push(message); return Promise.resolve(); } },
});

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["card", "press", "switch", "text", "theme"].map((name) => `${APP}/src/ui/${name}`),
  ...["avatar", "button", "field", "states", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/haptics", "@/bridge/toast", "@/bridge/use-online", "@/data/streams", "@/data/use-act", "@/scoring/ask", "@tanstack/react-query",
  "~/app/invitations/actions", "~/app/matches/streamers", "~/app/tournaments/scorers", "~/lib/auth",
]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
for (const file of ["ui/list", "ui/load-state", "scoring/people", "scoring/named-people", "scoring/invited-scorers"]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));

const { InvitedScorers } = (await import("../../../mobile/src/scoring/invited-scorers" as string)) as { InvitedScorers: ComponentType<{ match: InviteMatch; from?: string; offline: boolean }> };
const { Streamers } = (await import("../../../mobile/src/streams/streamers" as string)) as { Streamers: ComponentType<{ matchId: string }> };

const match = { id: "m1", team1: { name: "Lions" }, team2: { name: "Hawks" } } as InviteMatch;
const scorers = () => render(<InvitedScorers match={match} from="Asha Rao" offline={!online} />);
const streamers = () => render(<Streamers matchId="m1" />);

beforeEach(() => { cleanup(); out.length = 0; asked.length = 0; online = true; });

describe.each([
  ["to score", scorers, "to help score a match", "score", "scorers of m1", "no scorer: i1 m1"],
  ["to run the graphics", streamers, "to run the graphics", "stream", "streamers of m1", "no streamer: i1 m1"],
])("who is invited %s and not here yet, in the app", (_, list, to, page, of, taken) => {
  it("tells who hears the screen that a tap opens a row, and that it is open", () => {
    const { getAllByTestId } = list();
    const open = () => getAllByTestId("invited").map((row) => row.getAttribute("aria-expanded"));
    expect(open()).toEqual(["false", "false"]);
    fireEvent.click(getAllByTestId("invited")[0]!);
    expect(open()).toEqual(["true", "false"]);
  });

  it("can be sent the message again, or have this match taken out of their invitation", () => {
    const { getAllByTestId, getByTestId } = list();
    expect(new Set(asked)).toEqual(new Set([of]));
    fireEvent.click(getAllByTestId("invited")[0]!);
    fireEvent.click(getByTestId("send-again"));
    fireEvent.click(getByTestId("take-back"));
    expect(out).toEqual([expect.stringMatching(new RegExp(`^Asha Rao invited you ${to}[^]*/matches/m1/${page}\\?invite=${RAVI}`)), taken]);
  });

  it("stays as it is without a connection", () => {
    online = false;
    const { getAllByTestId, getByTestId } = list();
    fireEvent.click(getAllByTestId("invited")[0]!);
    fireEvent.click(getByTestId("take-back"));
    expect(out).toEqual([]);
  });
});

describe("who runs the graphics of a match, in the app", () => {
  it("are those who do, then who is invited; while somebody more is typed neither is in the way", () => {
    const { container, getByTestId, queryAllByTestId } = streamers();
    expect(container.textContent).toMatch(/Mira Sen.*Invited, not here yet.*ravi@example\.com/);
    fireEvent.input(getByTestId("search"), { target: { value: "new@mail.example" } });
    expect(getByTestId("invite-streamer")).toBeTruthy();
    expect(queryAllByTestId("invited")).toEqual([]);
  });
});
