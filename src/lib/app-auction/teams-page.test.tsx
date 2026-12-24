// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { auctionData, lot, sale, team } from "~/components/auction/__fixtures__/auction";
import { summarise } from "~/lib/auction/summary";
import type { AuctionData, AuctionOwner, AuctionRules } from "~/lib/auction/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { parts } from "./__fixtures__/parts";

// As in `run-page.test.tsx`: a document for the page, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider, useQuery } = await import("@tanstack/react-query");

const APP = "../../../mobile";
const toasts: string[] = [];
/** What left the phone. */
const sent: string[] = [];
const shared: string[] = [];
const went: string[] = [];
const line = { answers: true };
/** How the tournament is read again, and who was invited: as it was when it was asked, however late the answer comes. */
const reads = { fail: false, ms: 0, invited: true, invitedMs: 0 };

/** The server: the auction's documents, the tournament's confirmed teams and those that want to play, who was asked by email. */
let docs: AuctionData;
let confirmed: string[];
let waiting: string[];
let asked: { invite_id: string; team_id: string; email: string }[];
const MORE = ["Falcons", "Kites", "Otters", "Pumas", "Ravens", "Stags", "Water Rats"];
const NAMES: Record<string, string> = { ta: "Lions", tb: "Tigers", tc: "Bears", td: "Hawks", te: "Hawk", ...Object.fromEntries(MORE.map((name, i) => [`m${i}`, name])) };
/** Who is on OpenScorer already. */
const MEMBERS: Record<string, AuctionOwner> = { "asha@example.com": { id: "asha", name: "Asha Rao" } };

const teams = () => docs.auction!.teams;
const putTeams = (next: ReturnType<typeof teams>) => { docs = { ...docs, auction: { ...docs.auction!, teams: next } }; };
const putRules = (rules: Partial<AuctionRules>) => { docs = { ...docs, auction: { ...docs.auction!, version: docs.auction!.version + 1, rules: { ...docs.auction!.rules, ...rules } } }; };
const own = (id: string, change: (owners: AuctionOwner[]) => AuctionOwner[]) => putTeams(teams().map((t) => (t.id === id ? { ...t, owners: change(t.owners) } : t)));
const entries = () => [...confirmed, ...waiting].map((id) => ({ id: `e-${id}`, team_id: id, status: confirmed.includes(id) ? "confirmed" : "pending", team: team(id, NAMES[id]!) }));

const asks = async <A,>(what: string, then: () => A) => {
  sent.push(what);
  await new Promise((ok) => setTimeout(ok, 100));
  const data = then();
  if (!line.answers) throw new Error("fetch failed");
  return { data, error: null };
};
const actions = {
  // As they are by now, with the owners they had.
  setAuctionTeams: (_: string, ids: string[]) => asks(`teams ${ids.join(" ")}`, () => putTeams(ids.map((id) => ({ ...team(id, NAMES[id]!), owners: teams().find((t) => t.id === id)?.owners ?? [] })))),
  saveAuctionRules: (_: string, rules: Partial<AuctionRules>) => asks(`rules ${JSON.stringify(rules)}`, () => putRules(rules)),
  setAuctionPlayersCategory: undefined,
  getPendingAuctionOwners: async () => {
    const answer = reads.invited ? { data: [...asked], error: null } : { data: null, error: "fetch failed" };
    await new Promise((ok) => setTimeout(ok, reads.invitedMs));
    return answer;
  },
  inviteAuctionOwner: (_: string, id: string, email: string) => asks(`invite ${id} ${email}`, () => {
    const member = MEMBERS[email];
    if (member) {
      own(id, (owners) => [...owners, member]);
      return { status: "added_owner", name: member.name };
    }
    if (asked.some((i) => i.team_id === id && i.email === email)) return { status: "already_invited" };
    asked.push({ invite_id: `i-${email}`, team_id: id, email });
    return { status: "invited" };
  }),
  removeAuctionOwner: (_: string, id: string, owner: string) => asks(`remove ${id} ${owner}`, () => own(id, (owners) => owners.filter((o) => o.id !== owner))),
  cancelAuctionOwnerInvite: (_: string, invite: string, id: string) => asks(`cancel ${id} ${invite}`, () => { asked = asked.filter((i) => i.invite_id !== invite || i.team_id !== id); }),
};

for (const file of [
  `${APP}/node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs`,
  ...["avatar", "button", "card", "chip", "dock", "field", "list", "press", "screen", "sheet", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/data/matches",
]) vi.doMock(file, () => parts);
/** What the page's address asks for beside it. */
let address: Record<string, string | undefined> = {};
vi.doMock(`${APP}/node_modules/expo-router`, () => ({
  useIsFocused: () => true, useLocalSearchParams: () => address,
  router: { dismissTo: (to: string) => void went.push(to), setParams: (to: typeof address) => { address = { ...address, ...to }; } },
}));
// The app has its own copies: its pages are drawn by the one React here.
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
vi.doMock(`${APP}/node_modules/react-native`, () => ({ ActivityIndicator: () => null, View: parts.View, Platform: parts.Platform, Keyboard: parts.Keyboard, Share: { share: async ({ message }: { message: string }) => void shared.push(message) } }));
for (const file of ["data/list-query", "data/one-request", "data/use-sending", "tournaments/add-teams", "tournaments/send", "scoring/ask", "ui/load-state"]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
vi.doMock("@/ui/states", () => ({ Empty: ({ title }: { title: string }) => <p>{title}</p>, Bone: () => null, CouldNotLoad: ({ what, onRetry }: { what: string; onRetry: () => void }) => <button data-testid="again" onClick={onRetry}>Could not load {what}</button> }));
vi.doMock("@/ui/go", () => ({ go: (to: string) => went.push(to) }));
vi.doMock("@/bridge/toast", () => ({ toast: Object.fromEntries(["success", "error", "message"].map((kind) => [kind, (said: string) => toasts.push(said)])) }));
vi.doMock("@/data/in-front", () => ({ useKeptFresh: () => ({ refresh: async () => undefined }) }));
const pageKey = ["matches", "tournament", "t1"];
vi.doMock("@/data/tournament", () => ({
  tournamentKey: () => pageKey,
  useRegistrableTeams: () => ({ isSuccess: true, data: [{ id: "td", name: "Hawks", short_name: "HAW", players: 0 }] }),
  useViewerQuery: () => ({ isSuccess: true }),
  useTournamentPage: () => useQuery({
    queryKey: pageKey,
    queryFn: async () => {
      await new Promise((ok) => setTimeout(ok, reads.ms));
      if (reads.fail) throw new Error("fetch failed");
      return { tournament: { id: "t1" }, entries: entries(), matches: [] };
    },
    staleTime: Infinity,
  }),
  useTournamentViewer: () => ({ organiser: true, teams: [] }),
}));
/** Puts a team into the tournament: one made on the spot, or one there is. It is on the page with the answer. */
const joins = async (id: string) => {
  await new Promise((ok) => setTimeout(ok, 100));
  confirmed.push(id);
  return { team: team(id, NAMES[id]!), status: "confirmed", entryId: `e-${id}` };
};
vi.doMock("~/app/tournaments/actions", () => ({ createTournamentTeam: () => joins("te"), registerTeamForTournament: (_: string, id: string) => joins(id), updateRegistrationStatus: undefined }));
vi.doMock("~/app/tournaments/auction-actions", () => actions);
vi.doMock("~/lib/auth", () => ({ useAuth: () => ({ user: { id: "org", user_metadata: { full_name: "Nils Holm" } } }) }));

// Not for the type checker: what the page is made of is the app's, and has its own types there.
const { Teams } = (await import("../../../mobile/src/auction/setup/teams" as string)) as { Teams: ComponentType<{ now: unknown }> };

/** The page on a phone. A change of the auction is only seen once it is heard. */
async function phone() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const drawn = () => {
    const { auction, pool, results, live } = docs;
    return <Teams now={{ ...docs, id: "t1", line: "good", status: live?.status ?? "setup", refresh: () => undefined, sum: summarise(auction!, pool, results, live) }} />;
  };
  const page = render(drawn(), { wrapper });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  await pass(50);
  return {
    pass,
    says: (id: string) => page.queryByTestId(id)?.textContent?.replace(/\u00a0/g, " ") ?? null,
    all: () => page.container.textContent!.replace(/\u00a0/g, " "),
    /** What the server has by now is on the page. */
    hear: async () => { await act(async () => page.rerender(drawn())); await pass(50); },
    tap: async (id: string) => { await act(async () => { fireEvent.click(page.getByTestId(id)); }); await pass(10); },
    type: (id: string, value: string) => { fireEvent.input(page.getByTestId(id), { target: { value } }); },
    value: (id: string) => (page.queryByTestId(id) as HTMLInputElement | null)?.value,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  docs = auctionData({ status: "setup" });
  confirmed = ["ta", "tb"];
  waiting = [];
  asked = [];
  address = {};
  line.answers = true;
  Object.assign(reads, { fail: false, ms: 0, invited: true, invitedMs: 0 });
  for (const list of [toasts, sent, shared, went]) list.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("choosing the teams", () => {
  it("saves them all at once, and says before what a team left out loses", async () => {
    docs = auctionData({ status: "setup", sales: [{ ...sale("p1", "Asha Rao", "ta", 0), kind: "pre" }] });
    confirmed = ["ta", "tb", "tc"];
    const p = await phone();
    expect(p.all()).toContain("Bears is in the tournament and does not take part.");
    await p.tap("choose-teams");
    await p.tap("tick-Lions");
    expect(p.says("lost")).toBe("Lions loses its owner and 1 player, who goes back to the list.");
    await p.tap("tick-Bears");
    expect(p.says("save-teams")).toBe("Save 2 teams");
    await p.tap("tick-Tigers");
    expect(p.says("save-teams")).toBe("Save 1 team");
    await p.tap("tick-Tigers");
    await p.tap("save-teams");
    await p.tap("save-teams");
    expect(p.says("save-teams")).toBe("Saving");
    await p.pass(200);
    expect(sent).toEqual(["teams tc tb"]);
    expect(toasts).toEqual(["2 teams take part"]);
    expect(p.says("sheet")).toBeNull();
  });

  it("shows the teams as they were saved before the documents have them, and from then on what those say", async () => {
    ownersBid();
    confirmed = ["ta", "tb", "tc"];
    const p = await phone();
    const shown = () => ["Bears", "Lions", "Tigers"].filter((name) => p.says(`team-${name}`) !== null);
    await p.tap("choose-teams");
    await p.tap("tick-Tigers");
    await p.tap("tick-Bears");
    await p.tap("save-teams");
    await p.pass(200);
    expect(toasts).toEqual(["2 teams take part"]);
    expect(shown()).toEqual(["Bears", "Lions"]);
    expect(p.says("team-Lions")).toContain("Owner: Owner");
    expect(p.all()).toContain("Tigers is in the tournament and does not take part.");
    // Opened again, they are what is ticked.
    await p.tap("choose-teams");
    expect(p.says("save-teams")).toBe("Save 2 teams");
    await p.tap("save-teams");
    expect(sent).toEqual(["teams tc ta"]);
    putTeams([team("tb", "Tigers")]);
    await p.hear();
    expect(shown()).toEqual(["Tigers"]);
    // Something newer is here before the answer: that stays.
    await p.tap("choose-teams");
    await p.tap("tick-Bears");
    await p.tap("save-teams");
    putTeams([team("tc", "Bears"), team("ta", "Lions")]);
    await p.hear();
    await p.pass(200);
    expect(toasts).toHaveLength(2);
    expect(shown()).toEqual(["Bears", "Lions"]);
  });

  it("sends nothing where nothing was changed", async () => {
    const p = await phone();
    await p.tap("choose-teams");
    await p.tap("save-teams");
    expect(p.says("sheet")).toBeNull();
    expect(sent).toEqual([]);
  });

  it.each([
    ["name", team("ta", "Lion Cubs", "owner-a")],
    ["short name", { ...team("ta", "Lions", "owner-a"), short_name: "CUB" }],
  ])("sends the same teams where one has another %s by now: the auction keeps its own", async (_, before) => {
    putTeams([before, team("tb", "Tigers")]);
    const p = await phone();
    await p.tap("choose-teams");
    await p.tap("save-teams");
    await p.pass(200);
    expect(sent).toEqual(["teams ta tb"]);
    await p.hear();
    expect(p.says("team-Lions")).not.toBeNull();
    expect(teams()[0]).toEqual(team("ta", "Lions", "owner-a"));
  });

  it("follows another organiser, and keeps what was tapped here", async () => {
    confirmed = ["ta", "tb", "tc"];
    const p = await phone();
    await p.tap("choose-teams");
    await p.tap("tick-Tigers");
    putTeams([...teams(), team("tc", "Bears")]);
    await p.hear();
    await p.tap("save-teams");
    await p.pass(200);
    expect(sent).toEqual(["teams tc ta"]);
  });

  it.each([
    ["made on the spot", "make-team", "te"],
    ["there was before", "add-Hawks", "td"],
  ])("has a team %s ticked, and saves nothing while it is on its way", async (_, put, id) => {
    const p = await phone();
    await p.tap("choose-teams");
    await p.tap("add-team");
    p.type("search", "Hawk");
    await p.tap(put);
    await p.tap("added");
    // Saved now, the auction would go without it.
    await p.tap("save-teams");
    expect(p.says("sheet")).not.toBeNull();
    await p.pass(200);
    expect(p.says("save-teams")).toBe("Save 3 teams");
    // Looked for another one, and none added.
    await p.tap("add-team");
    await p.tap("added");
    expect(p.says("save-teams")).toBe("Save 3 teams");
    await p.tap("save-teams");
    await p.pass(200);
    expect(sent).toEqual([`teams ${id} ta tb`]);
  });

  it("finds one of nine or more by its name, and ticks them all at once", async () => {
    confirmed = ["ta", "tb", ...MORE.map((_, i) => `m${i}`)];
    const p = await phone();
    await p.tap("choose-teams");
    p.type("search", "wat");
    expect(["Lions", "Otters", "Water Rats"].map((name) => p.says(`tick-${name}`) !== null)).toEqual([false, false, true]);
    await p.tap("tick-Water Rats");
    expect(p.says("save-teams")).toBe("Save 3 teams");
    await p.tap("Tick all");
    expect(p.says("save-teams")).toBe("Save 9 teams");
    // A new one is not hidden by what was looked for before it.
    await p.tap("add-team");
    await p.tap("add-Hawks");
    await p.tap("added");
    await p.pass(200);
    expect(p.says("tick-Hawks")).not.toBeNull();
  });

  it("marks a team that has left the tournament only once a second look has not found it either", async () => {
    confirmed = ["tb"];
    reads.ms = 500;
    const p = await phone();
    const left = (name: string) => p.says(`team-${name}`)!.includes("No longer in the tournament");
    await p.pass(500);
    expect(left("Lions")).toBe(false);
    reads.fail = true;
    await p.pass(500);
    expect(left("Lions")).toBe(false);
    reads.fail = false;
    await p.tap("choose-teams");
    await p.pass(500);
    expect([left("Lions"), left("Tigers")]).toEqual([true, false]);
    // Once it runs nobody can do anything about it.
    docs = auctionData();
    await p.hear();
    expect(left("Lions")).toBe(false);
  });

  it("can be saved from the list as it was read last, where it knows all teams of the auction", async () => {
    confirmed.push("tc");
    const p = await phone();
    reads.fail = true;
    await p.tap("choose-teams");
    await p.pass(100);
    await p.tap("tick-Bears");
    await p.tap("save-teams");
    await p.pass(200);
    expect(sent).toEqual(["teams tc ta tb"]);
  });

  it("saves without a team that has left the tournament, which the server would refuse for all of them", async () => {
    const p = await phone();
    confirmed = ["tb"];
    // The page still has what it read before; the list reads it again.
    await p.tap("choose-teams");
    await p.pass(50);
    expect(p.says("lost")).toBe("Lions is no longer in the tournament and leaves the auction. Lions loses its owner.");
    await p.tap("save-teams");
    await p.pass(200);
    expect(sent).toEqual(["teams tb"]);
    expect(toasts).toEqual(["1 team takes part"]);
  });

  it.each([
    ["ticked", ["tick-Hawks"], "save-teams", "Save 4 teams"],
    ["opened again", ["pull-down", "choose-teams"], "save-teams", "Save 3 teams"],
    ["opened to add one", ["add-team"], "added", "Done"],
  ])("a late answer closes nothing that was %s since", async (_, taps, there, says) => {
    confirmed = ["ta", "tb", "tc", "td"];
    const p = await phone();
    await p.tap("choose-teams");
    await p.tap("tick-Bears");
    await p.tap("save-teams");
    for (const tap of taps) await p.tap(tap);
    await p.pass(200);
    expect(toasts).toEqual(["3 teams take part"]);
    await p.hear();
    expect(p.says(there)).toBe(says);
  });

  it("takes no team for gone before the tournament was read again: it may have been put in since", async () => {
    const p = await phone();
    // By another organiser, into both at once.
    confirmed.push("tc");
    putTeams([...teams(), team("tc", "Bears", "owner-c")]);
    reads.ms = 1000;
    reads.fail = true;
    await p.hear();
    await p.tap("choose-teams");
    expect(p.says("save-teams")).toBe("Save 2 teams");
    expect(p.says("lost")).toBeNull();
    await p.tap("save-teams");
    await p.pass(1000);
    expect(p.says("lost")).toBeNull();
    expect(p.says("again")).toBe("Could not load the teams");
    await p.tap("save-teams");
    expect(sent).toEqual([]);
    reads.fail = false;
    await p.tap("again");
    await p.pass(1000);
    expect(p.says("save-teams")).toBe("Save 3 teams");
  });

  it("reads the tournament again for each team it does not know, also after one that has left", async () => {
    const p = await phone();
    confirmed = ["tb"];
    await p.tap("choose-teams");
    await p.pass(50);
    confirmed.push("tc");
    putTeams([...teams(), team("tc", "Bears", "owner-c")]);
    await p.hear();
    expect(p.says("lost")).toBe("Lions is no longer in the tournament and leaves the auction. Lions loses its owner.");
    expect(p.says("save-teams")).toBe("Save 2 teams");
  });

  it("closes once the auction has started, and says why", async () => {
    confirmed.push("tc");
    const p = await phone();
    await p.tap("choose-teams");
    docs = auctionData();
    await p.hear();
    expect(p.says("sheet")).toBeNull();
    expect(toasts).toEqual(["The auction has started. Its teams are fixed now"]);
    expect(p.says("choose-teams")).toBeNull();
    expect(p.all()).toContain("The teams are fixed since the auction started.");
    // Nobody can do anything about it any more.
    expect(p.all()).not.toContain("does not take part");
  });
});

describe("the teams, by the large key alone", () => {
  const RUN = "/tournaments/t1/auction/run";

  it("are chosen from at once, all of them are ticked while fewer than two take part, and then it leads back", async () => {
    putTeams([]);
    confirmed = ["ta", "tb", "tc"];
    address = { choose: "1" };
    const p = await phone();
    expect(p.says("save-teams")).toBe("Save 3 teams");
    await p.tap("save-teams");
    await p.pass(200);
    await p.hear();
    expect(sent).toEqual(["teams tc ta tb"]);
    expect(p.says("sheet")).toBeNull();
    // Asked for once: it does not come up again by itself.
    expect(address.choose).toBeUndefined();
    await p.tap("teams-done");
    expect(went).toEqual([RUN]);
  });

  it("are added until there are two: saved before that, they would lead nowhere", async () => {
    putTeams([]);
    confirmed = [];
    const p = await phone();
    expect([p.says("choose-teams"), p.says("teams-done")]).toEqual(["Choose the teams", null]);
    await p.tap("choose-teams");
    expect([p.says("add-team"), p.says("save-teams")]).toEqual(["Add a team", null]);
    expect(p.says("sheet")).toContain("An auction takes at least two");
    await p.tap("add-team");
    p.type("search", "Hawk");
    await p.tap("make-team");
    await p.tap("added");
    await p.pass(200);
    expect([p.says("add-team"), p.says("save-teams")]).toEqual(["Add a team", "Save 1 team"]);
    await p.tap("add-team");
    await p.tap("add-Hawks");
    await p.tap("added");
    await p.pass(200);
    expect(p.says("save-teams")).toBe("Save 2 teams");
    await p.tap("save-teams");
    await p.pass(200);
    await p.hear();
    expect(sent).toEqual(["teams te td"]);
    expect(p.says("teams-done")).toBe("Done");
  });

  it("are not said to be none where some wait for the organiser's yes: that is the way to them", async () => {
    putTeams([]);
    confirmed = [];
    waiting = ["tc", "td"];
    const p = await phone();
    await p.tap("choose-teams");
    expect(p.says("asking")).toBe("2 teams want to play Bears and Hawks. Accept them in the tournament first ");
    await p.tap("asking");
    expect(went).toEqual(["/tournaments/t1?tab=teams"]);
    expect(p.says("sheet")).toBeNull();
    [confirmed, waiting] = [waiting, []];
    await p.tap("choose-teams");
    await p.pass(50);
    expect([p.says("asking"), p.says("save-teams")]).toEqual([null, "Save 2 teams"]);
  });

  it("one of two may stay out: with two in, they are ticked as the auction has them", async () => {
    confirmed = ["ta", "tb", "tc"];
    const p = await phone();
    await p.tap("choose-teams");
    expect(p.says("save-teams")).toBe("Save 2 teams");
  });

  it("are no longer chosen once it runs, whatever the address asks for", async () => {
    docs = auctionData();
    address = { choose: "1" };
    const p = await phone();
    await p.pass(50);
    expect([p.says("sheet"), p.says("teams-done")]).toEqual([null, null]);
    expect(toasts).toEqual(["The auction has started. Its teams are fixed now"]);
  });
});

const ownersBid = () => {
  docs = auctionData({ status: "setup", rules: { owner_bidding: true } });
};

describe("a new owner", () => {
  beforeEach(ownersBid);

  it("on OpenScorer already, bids at once; an address with a mistake is not sent", async () => {
    const p = await phone();
    expect(p.says("team-Tigers")).toContain("No owner yet");
    await p.tap("team-Tigers");
    // Nothing typed is no mistake yet.
    await p.tap("add-owner");
    expect(p.all()).not.toContain("This is not a whole email address");
    p.type("owner-email", "asha@example");
    await p.tap("add-owner");
    expect(p.all()).toContain("This is not a whole email address");
    expect(sent).toEqual([]);
    // As a mail app copies it.
    p.type("owner-email", "Asha <Asha@Example.com>, ");
    expect(p.all()).not.toContain("This is not a whole email address");
    await p.tap("add-owner");
    await p.pass(200);
    expect(sent).toEqual(["invite tb asha@example.com"]);
    expect(toasts).toEqual(["Asha Rao can bid for Tigers"]);
    await p.hear();
    expect(p.says("team-Tigers")).toContain("Owner: Asha Rao");
  });

  it("anybody else is sent the site's message by hand, also a second time", async () => {
    const p = await phone();
    await p.tap("team-Tigers");
    p.type("owner-email", "ravi@example.com");
    line.answers = false;
    await p.tap("add-owner");
    await p.pass(200);
    expect(toasts).toEqual([NETWORK_ERROR_MESSAGE]);
    // It was there all the same: tapped again, there is no second one.
    line.answers = true;
    await p.tap("add-owner");
    await p.pass(200);
    expect(p.all()).toContain("No email goes out by itself");
    await p.tap("send-message");
    expect(shared).toEqual([expect.stringMatching(/^Nils Holm invited you to bid for Tigers in the Summer League auction on OpenScorer\nOpen .+using ravi@example\.com\.$/)]);
    await p.tap("Done");
    expect(p.says("team-Tigers")).toContain("ravi@example.com has not signed in yet");
    // Asked already, perhaps by another organiser: the message is all they lack.
    p.type("owner-email", "ravi@example.com");
    await p.tap("add-owner");
    expect(p.says("send-message")).not.toBeNull();
    expect(sent).toEqual(["invite tb ravi@example.com"]);
    asked = [];
    own("tb", () => [{ id: "ravi", name: "Ravi Nair" }]);
    await p.hear();
    expect(p.says("team-Tigers")).toContain("Owner: Ravi Nair");
    expect(p.says("team-Tigers")).not.toContain("has not signed in");
  });

  it("a new address: its message is there with the answer, before the list is read again", async () => {
    const p = await phone();
    await p.tap("team-Tigers");
    p.type("owner-email", "zoya@example.com");
    await p.tap("add-owner");
    await p.pass(100);
    expect(p.all()).toContain("zoya@example.com is not on OpenScorer yet. No email goes out by itself");
    await p.pass(200);
    expect(p.says("invite-zoya@example.com")).toContain("Has not signed in yet");
    await p.tap("send-message");
    expect(shared).toHaveLength(1);
    // They sign in with the message still open.
    asked = [];
    own("tb", () => [{ id: "zoya", name: "Zoya Das" }]);
    await p.hear();
    expect(p.says("send-message")).toBeNull();
    expect(p.says("add-owner")).not.toBeNull();
  });
});

it("whom to send the message is said also where the sheet was closed before the answer", async () => {
  ownersBid();
  const p = await phone();
  await p.tap("team-Tigers");
  p.type("owner-email", "ravi@example.com");
  await p.tap("add-owner");
  await p.tap("pull-down");
  await p.pass(200);
  expect(toasts).toEqual(["ravi@example.com still needs your message. Tap Tigers to send it"]);
  expect(p.says("team-Tigers")).toContain("ravi@example.com has not signed in yet");
});

describe("one owner after the other", () => {
  beforeEach(ownersBid);

  it("keeps the next address, typed while the first is on its way", async () => {
    const p = await phone();
    await p.tap("team-Tigers");
    p.type("owner-email", "asha@example.com");
    await p.tap("add-owner");
    p.type("owner-email", "ravi@example.com");
    await p.pass(200);
    expect(toasts).toEqual(["Asha Rao can bid for Tigers"]);
    expect(p.value("owner-email")).toBe("ravi@example.com");
    await p.tap("add-owner");
    await p.pass(200);
    await p.tap("Done");
    expect(p.value("owner-email")).toBe("");
    // Asked already: there is only the message to send, and then the next address.
    p.type("owner-email", "ravi@example.com");
    await p.tap("add-owner");
    await p.tap("Done");
    expect(p.value("owner-email")).toBe("");
  });

  it("of two teams: neither waits for the other, nor says that it is adding one", async () => {
    const p = await phone();
    await p.tap("team-Tigers");
    p.type("owner-email", "asha@example.com");
    await p.tap("add-owner");
    await p.tap("pull-down");
    await p.tap("team-Lions");
    p.type("owner-email", "ravi@example.com");
    expect(p.says("add-owner")).toBe("Add an owner");
    await p.tap("add-owner");
    await p.pass(200);
    expect(sent).toEqual(["invite tb asha@example.com", "invite ta ravi@example.com"]);
    expect(p.says("send-message")).not.toBeNull();
  });
});

describe("the owners of a team", () => {
  beforeEach(ownersBid);

  it("can be taken out after a question, and an invitation back", async () => {
    asked = [{ invite_id: "i1", team_id: "ta", email: "ravi@example.com" }];
    own("ta", () => [{ id: "kiran", name: "Kiran Das" }]);
    const p = await phone();
    await p.tap("team-Lions");
    await p.tap("Remove Kiran Das");
    expect(p.says("sheet")).toContain("They can no longer bid for Lions.");
    expect(sent).toEqual([]);
    await p.tap("remove-owner");
    await p.pass(200);
    await p.hear();
    expect(p.says("team-Lions")).not.toContain("Owner:");
    await p.tap("invite-ravi@example.com");
    await p.tap("take-back");
    await p.pass(200);
    expect(sent).toEqual(["remove ta kiran", "cancel ta i1"]);
    expect(p.says("team-Lions")).toContain("No owner yet");
    expect(p.says("take-back")).toBeNull();
  });

  it("taken out, somebody is gone with the answer, before the news of it is here", async () => {
    own("ta", () => [{ id: "asha", name: "Asha Rao" }]);
    const p = await phone();
    await p.tap("team-Lions");
    await p.tap("Remove Asha Rao");
    await p.tap("remove-owner");
    expect(p.says("sheet")).toContain("Asha Rao");
    await p.pass(200);
    expect(toasts).toEqual(["Asha Rao no longer bids for Lions"]);
    expect(p.says("sheet")).not.toContain("Asha Rao");
    expect(p.says("sheet")).toContain("Nobody yet.");
    // Out by mistake: in again before anything was heard of it.
    p.type("owner-email", "asha@example.com");
    await p.tap("add-owner");
    await p.pass(200);
    await p.hear();
    expect(p.says("Remove Asha Rao")).not.toBeNull();
  });

  it("taken out, and put in again by another organiser, somebody is there again", async () => {
    const asha = [{ id: "asha", name: "Asha Rao" }];
    own("ta", () => asha);
    const p = await phone();
    await p.tap("team-Lions");
    await p.tap("Remove Asha Rao");
    await p.tap("remove-owner");
    // The news of it is quicker than the answer.
    own("ta", () => []);
    await p.hear();
    await p.pass(200);
    own("ta", () => asha);
    await p.hear();
    expect(p.says("Remove Asha Rao")).not.toBeNull();
    expect(p.says("remove-owner")).toBeNull();
  });

  it("taken out by a tap whose answer got lost, and put in again, somebody is not asked about at once", async () => {
    own("ta", () => [{ id: "asha", name: "Asha Rao" }]);
    const p = await phone();
    await p.tap("team-Lions");
    await p.tap("Remove Asha Rao");
    line.answers = false;
    await p.tap("remove-owner");
    await p.pass(200);
    await p.hear();
    line.answers = true;
    p.type("owner-email", "asha@example.com");
    await p.tap("add-owner");
    await p.pass(200);
    await p.hear();
    expect(p.says("Remove Asha Rao")).not.toBeNull();
  });

  it("one invitation on its way back is not taken for another one", async () => {
    asked = ["ravi", "zoya"].map((name) => ({ invite_id: `i-${name}`, team_id: "ta", email: `${name}@example.com` }));
    const p = await phone();
    await p.tap("team-Lions");
    await p.tap("invite-ravi@example.com");
    await p.tap("take-back");
    expect(p.says("take-back")).toBe("Taking it back");
    await p.tap("invite-zoya@example.com");
    expect(p.says("take-back")).toBe("Take the invitation back");
    await p.tap("take-back");
    await p.pass(200);
    expect(sent).toEqual(["cancel ta i-ravi"]);
    expect(toasts).toEqual(["ravi@example.com is not invited any more"]);
    expect(p.says("invite-ravi@example.com")).toBeNull();
    expect(p.says("invite-zoya@example.com")).toContain("Has not signed in yet");
    await p.tap("invite-zoya@example.com");
    expect(p.says("take-back")).toBeNull();
  });

  it("asked by two organisers, somebody stands there once, and both invitations go back", async () => {
    asked = ["i1", "i2"].map((invite_id) => ({ invite_id, team_id: "ta", email: "ravi@example.com" }));
    const p = await phone();
    await p.tap("team-Lions");
    await p.tap("invite-ravi@example.com");
    await p.tap("take-back");
    await p.pass(200);
    expect(sent).toEqual(["cancel ta i1", "cancel ta i2"]);
    expect(p.says("invite-ravi@example.com")).toBeNull();
  });

  it("an invitation taken back is gone with the answer, also where the list cannot be read again", async () => {
    // One and the same invitation, for two teams.
    asked = ["ta", "tb"].map((team_id) => ({ invite_id: "i1", team_id, email: "ravi@example.com" }));
    asked.push({ invite_id: "i2", team_id: "ta", email: "zoya@example.com" });
    const p = await phone();
    await p.tap("team-Lions");
    await p.tap("invite-ravi@example.com");
    await p.tap("take-back");
    reads.invited = false;
    await p.pass(200);
    expect(toasts).toEqual(["ravi@example.com is not invited any more"]);
    expect(p.says("invite-ravi@example.com")).toBeNull();
    expect(p.says("take-back")).toBeNull();
    expect(p.says("invite-zoya@example.com")).not.toBeNull();
    expect(p.says("team-Tigers")).toContain("ravi@example.com has not signed in yet");
  });

  it("an invitation taken back does not come back with a list that was asked for before", async () => {
    asked = [{ invite_id: "i1", team_id: "ta", email: "ravi@example.com" }];
    const p = await phone();
    reads.invitedMs = 1000;
    await p.tap("team-Lions");
    await p.tap("invite-ravi@example.com");
    await p.tap("take-back");
    await p.pass(1000);
    expect(toasts).toHaveLength(1);
    expect(p.says("invite-ravi@example.com")).toBeNull();
  });

  it("are read again as the sheet opens: nobody is sent the message of an invitation another organiser took back", async () => {
    asked = [{ invite_id: "i1", team_id: "ta", email: "ravi@example.com" }];
    const p = await phone();
    expect(p.says("team-Lions")).toContain("ravi@example.com has not signed in yet");
    asked = [];
    await p.tap("team-Lions");
    await p.pass(50);
    expect(p.says("invite-ravi@example.com")).toBeNull();
    expect(p.says("team-Lions")).not.toContain("ravi@example.com");
  });

  it("says that it could not read who was invited, and reads it again", async () => {
    reads.invited = false;
    asked = [{ invite_id: "i1", team_id: "ta", email: "ravi@example.com" }];
    const p = await phone();
    // Not known is not nobody.
    expect(p.says("team-Tigers")).not.toContain("No owner yet");
    await p.tap("team-Lions");
    reads.invited = true;
    expect(p.says("again")).toBe("Could not load who was invited");
    await p.tap("again");
    expect(p.says("invite-ravi@example.com")).toContain("Has not signed in yet");
  });

  it("close when the rules let nobody bid from a phone any more", async () => {
    const p = await phone();
    await p.tap("team-Tigers");
    docs = auctionData({ status: "setup" });
    await p.hear();
    expect(p.says("sheet")).toBeNull();
    expect(toasts).toEqual(["Owners no longer bid from their phones"]);
  });

  it("are five at most with those who were asked: a sixth would sign in and be none", async () => {
    own("ta", () => ["a", "b", "c"].map((id) => ({ id, name: `Owner ${id}` })));
    asked = [{ invite_id: "i1", team_id: "ta", email: "ravi@example.com" }];
    const p = await phone();
    await p.tap("team-Lions");
    p.type("owner-email", "zoya@example.com");
    await p.tap("add-owner");
    await p.pass(200);
    await p.tap("Done");
    expect(p.says("add-owner")).toBeNull();
    expect(p.says("sheet")).toContain("A team has 5 owners at most, with those who were asked.");
  });

  it("are not added any more once the auction is over, and that is said", async () => {
    docs = auctionData({ rules: { owner_bidding: true } });
    const p = await phone();
    await p.tap("team-Tigers");
    docs = auctionData({ status: "finished", rules: { owner_bidding: true } });
    await p.hear();
    expect(p.says("add-owner")).toBeNull();
    expect(p.says("sheet")).toContain("The auction is over. Nobody bids any more.");
    await p.tap("pull-down");
    expect(p.says("team-Lions")).toContain("Owner: Owner");
    expect(p.says("team-Tigers")).not.toContain("No owner yet");
    expect(p.all()).not.toContain("Tap a team to say who bids for it.");
  });

  it("nobody is sent an invitation to bid once the auction is over; it can still be taken back", async () => {
    docs = auctionData({ rules: { owner_bidding: true } });
    asked = [{ invite_id: "i1", team_id: "tb", email: "zoya@example.com" }];
    const p = await phone();
    await p.tap("team-Tigers");
    await p.tap("invite-zoya@example.com");
    expect(p.says("send-message")).not.toBeNull();
    docs = auctionData({ status: "finished", rules: { owner_bidding: true } });
    await p.hear();
    expect(p.says("send-message")).toBeNull();
    expect(p.says("sheet")).not.toContain("send them this message");
    expect(p.says("sheet")).toContain("The auction is over. Nobody bids any more.");
    await p.tap("take-back");
    await p.pass(200);
    expect(sent).toEqual(["cancel tb i1"]);
  });

  it("closes when the team is taken out by another organiser", async () => {
    const p = await phone();
    await p.tap("team-Tigers");
    putTeams(teams().filter((t) => t.id !== "tb"));
    await p.hear();
    expect(p.says("sheet")).toBeNull();
    expect(toasts).toEqual(["Tigers does not take part any more"]);
  });

  it("are named only where the rules let them bid, and the way there is shown", async () => {
    docs = auctionData();
    const p = await phone();
    await p.tap("let-owners-bid");
    await p.tap("let-owners-bid");
    await p.pass(200);
    expect(sent).toEqual(['rules {"owner_bidding":true}']);
    expect(p.says("let-owners-bid")).toBeNull();
    expect(p.all()).toContain("Tap a team to say who bids for it.");
    expect(went).toEqual([]);
    // Another organiser turns it off again, with a player up.
    docs = auctionData({ lot: lot() });
    putRules({ owner_bidding: false });
    await p.hear();
    expect(p.says("let-owners-bid")).toBeNull();
    expect(p.all()).toContain("Sell or pass the player on the block, then let owners bid.");
  });
});
