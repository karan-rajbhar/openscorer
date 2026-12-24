import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The screens on the server's own rules, not on answers made up for them:
 * each way in from its first tap to where the matches are.
 */

vi.mock("server-only", () => ({}));
const { state, auth, router, toast } = vi.hoisted(() => ({
  state: { client: null as unknown, ds: null as unknown },
  auth: { user: null as { id: string; user_metadata: object } | null, signInWithGoogle: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: { success: vi.fn() },
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "openscorer.test", "x-forwarded-proto": "https" }),
}));
vi.mock("next/navigation", async () => ({
  ...(await import("~/test/search-params")),
  useRouter: () => router,
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (to: string) => {
    throw new Error(`on to ${to}`);
  },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => state.client }));
vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));

import JoinPage from "~/app/join/[token]/page";
import { playersWithoutAccount } from "~/app/players/claims";
import PlayerPage from "~/app/players/[id]/page";
import { whichPath } from "~/lib/claims/words";
import { ME, PLAYER, world } from "~/lib/firebase/rpc/__fixtures__/claims";
import { serverClientFor } from "~/lib/firebase/server-client";
import { clearMetadataCache } from "~/lib/metadata-cache";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { FindMyself } from "./find-myself";
import { MyClaims } from "./my-claims";
import { TheirLink } from "./no-account";
import { WaitingAnswers } from "./waiting-answers";
import { WhichOne } from "./which-one";

const TEAM = { id: "t1", name: "Lakeside Juniors" };
const CAPTAIN = "cap1";
let w: Awaited<ReturnType<typeof world>>;
/** What that world calls them: the player as a scorer wrote it, and the two people. */
let player = "";
let me = "";
let captain = "";

/** Their device, and them on it. */
function be(id: string | null) {
  cleanup();
  getQueryClient().clear();
  auth.user = id ? { id, user_metadata: {} } : null;
  state.client = serverClientFor({
    ds: w.raw,
    db: w.db,
    getUser: async () => (id ? ({ id, email: null, phone: null, user_metadata: {} } as never) : null),
    isBlocked: async (uid) => w.blocked.has(uid),
  });
}

/** Nobody taps before all of it is there. */
async function settled() {
  await act(async () => {});
  await waitFor(() => expect(getQueryClient().isFetching()).toBe(0));
}
async function show(page: ReactNode) {
  const shown = render(<QueryProvider>{page}</QueryProvider>);
  await settled();
  return shown;
}
const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
/** In the dialog that is open. */
const tapThere = async (name: string) =>
  fireEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name }));
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const waiting = () => screen.findByText(`Waiting for ${captain} for ${TEAM.name} to say yes.`);

/** The captain makes the link: its secret, out of the message. */
async function linkFromCaptain() {
  be(CAPTAIN);
  return sendTheirLink();
}

/** The same without going away: what this visit remembers stays. */
async function sendTheirLink() {
  cleanup();
  const found = (await playersWithoutAccount(TEAM.id)).data!.find((p) => p.id === PLAYER)!;
  await show(<TheirLink player={found} team={TEAM} />);
  await tap("Send their link");
  const message = await screen.findByLabelText<HTMLTextAreaElement>("Message");
  return /https:\/\/openscorer\.test\/join\/([\w-]+)$/.exec(message.value)![1]!;
}

const openLink = async (token: string) => show(await JoinPage({ params: Promise.resolve({ token }) }));

/** By the link in the team's group. */
async function sayWhichOne(who = ME) {
  be(who);
  window.history.replaceState(null, "", whichPath(TEAM));
  const { data: players } = await playersWithoutAccount(TEAM.id);
  await show(<WhichOne team={TEAM} inSquad={false} players={players!} />);
  await tap(new RegExp(`^${player}`));
  await tapThere("That's me");
}

async function find() {
  be(ME);
  await show(<FindMyself uid={ME} noMatches offered />);
  await tap("Find my matches");
}

async function captainSays(answer: "Yes, it is" | "No, someone else") {
  be(CAPTAIN);
  await show(<WaitingAnswers uid={CAPTAIN} teamId={TEAM.id} />);
  await tap(answer);
  await tapThere(answer);
}

async function nothingWaitsForTheCaptain() {
  be(CAPTAIN);
  const { container } = await show(<WaitingAnswers uid={CAPTAIN} />);
  expect(container).toBeEmptyDOMElement();
}

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  clearMetadataCache();
  w = await world();
  state.ds = w.raw;
  await w.match("m1", [PLAYER, "a"]);
  const called = async (id: string) => String((await w.ds.getById("users", id))?.full_name);
  player = await called(PLAYER);
  me = await called(ME);
  captain = await called(CAPTAIN);
});

describe("their own link", () => {
  it("makes who opens it that player, once", async () => {
    const token = await linkFromCaptain();
    // The one who made it: to send on.
    await openLink(token);
    expect(title()).toBe(`Send this to ${player}`);

    be(null);
    await openLink(token);
    expect(title()).toBe("Is this you?");
    expect(screen.getByText(`${captain} sent you this`)).toBeInTheDocument();
    expect(
      screen.getByText("1 match and 10 runs become yours, and so does the place in the squad. This cannot be undone."),
    ).toBeInTheDocument();

    be(ME);
    await openLink(token);
    await tap("That's me");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/players/${ME}`));
    expect(toast.success).toHaveBeenCalledWith("1 match and 10 runs are yours now.");
    expect(w.matchesOf(ME)).toEqual(["m1"]);
    expect(w.squadsOf(ME)).toEqual(["t1"]);
    // A link to the page of before is in people's chats.
    const old = PlayerPage({ params: Promise.resolve({ id: PLAYER }) });
    await expect(old).rejects.toThrow(`on to /players/${ME}`);

    // Opened again it says how it ended; for anybody else it is used up.
    be(ME);
    await openLink(token);
    expect(await screen.findByText("1 match and 10 runs are yours now.")).toBeInTheDocument();
    be("cap2");
    await openLink(token);
    expect(title()).toBe("This link has been used");
  });

  it("passed on to somebody called otherwise it is asked about, and stays good", async () => {
    const token = await linkFromCaptain();
    be("cap2");
    await openLink(token);
    await tap("That's me");
    expect(await waiting()).toBeInTheDocument();

    await captainSays("No, someone else");
    expect(await screen.findByText(`You said ${player} is someone else.`)).toBeInTheDocument();
    be("cap2");
    await show(<MyClaims uid="cap2" />);
    expect(await screen.findByText(`They say ${player} is someone else.`)).toBeInTheDocument();

    be(ME);
    await openLink(token);
    await tap("That's me");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/players/${ME}`));
  });

  it("is the captain's yes to who has asked already", async () => {
    await sayWhichOne();
    await waiting();
    const token = await linkFromCaptain();
    be(ME);
    await openLink(token);
    // They have said it, so there is nothing left to tap.
    expect(await screen.findByText("1 match and 10 runs are yours now.")).toBeInTheDocument();
    await nothingWaitsForTheCaptain();
  });

  it.each(["not told of it yet", "told of it before"])("asks once more after a no (%s)", async (when) => {
    await sayWhichOne();
    await waiting();
    await captainSays("No, someone else");
    await screen.findByText(`You said ${player} is someone else.`);
    if (when === "told of it before") {
      be(ME);
      await show(<MyClaims uid={ME} />);
      await screen.findByText(`They say ${player} is someone else.`);
    }

    const token = await linkFromCaptain();
    be(ME);
    await openLink(token);
    expect(title()).toBe("Is this you?");
    await tap("That's me");
    expect(await waiting()).toBeInTheDocument();
    expect(w.matchesOf(ME)).toEqual([]);
    await captainSays("Yes, it is");
    expect(await screen.findByText(`${player} is ${me} now.`)).toBeInTheDocument();
  });

  it("is the same when it is opened again, and a new one after a no", async () => {
    await sayWhichOne();
    await waiting();
    const first = await linkFromCaptain();
    expect(await sendTheirLink()).toBe(first);

    cleanup();
    await show(<WaitingAnswers uid={CAPTAIN} teamId={TEAM.id} />);
    await tap("No, someone else");
    await tapThere("No, someone else");
    await screen.findByText(`You said ${player} is someone else.`);
    expect(await sendTheirLink()).not.toBe(first);
  });

  it("no longer works once there is a newer one", async () => {
    const first = await linkFromCaptain();
    // (Another day: on this one the same link is shown again.)
    const second = await linkFromCaptain();
    expect(second).not.toBe(first);
    be(ME);
    await openLink(first);
    expect(title()).toBe("This link no longer works");
  });
});

describe("one link for the whole team's group", () => {
  it("leads from one's own name to the captain's yes, and all matches move", async () => {
    // More than one round of them.
    for (let i = 2; i <= 23; i += 1) await w.match(`m${i}`, [PLAYER, "a"]);
    await sayWhichOne();
    expect(await waiting()).toBeInTheDocument();

    await captainSays("Yes, it is");
    expect(
      await screen.findByText(new RegExp(`^The matches of ${player} are going to ${me}\\. \\d+ of 23 so far\\.$`)),
    ).toBeInTheDocument();
    expect(await screen.findByText(`${player} is ${me} now.`)).toBeInTheDocument();
    expect(w.matchesOf(ME)).toHaveLength(23);
    expect(w.matchesOf(PLAYER)).toEqual([]);

    be(ME);
    await show(<MyClaims uid={ME} />);
    expect(await screen.findByText("23 matches and 230 runs are yours now.")).toBeInTheDocument();
  });

  it("asks each team that has the player, and tells who is still to answer", async () => {
    await w.inSquad("t2", PLAYER);
    const other = String((await w.ds.getById("users", "cap2"))?.full_name);
    await sayWhichOne();
    expect(
      await screen.findByText(`Waiting for ${captain} for ${TEAM.name} and ${other} for Hilltop to say yes.`),
    ).toBeInTheDocument();

    await captainSays("Yes, it is");
    expect(await screen.findByText(/^You said yes\./)).toBeInTheDocument();
    expect(w.matchesOf(ME)).toEqual([]);
    be(ME);
    await show(<MyClaims uid={ME} />);
    expect(await screen.findByText(`Waiting for ${other} for Hilltop to say yes.`)).toBeInTheDocument();

    be("cap2");
    await show(<WaitingAnswers uid="cap2" />);
    await tap("Yes, it is");
    await tapThere("Yes, it is");
    expect(await screen.findByText(`${player} is ${me} now.`)).toBeInTheDocument();
    expect(w.squadsOf(ME)).toEqual(["t1", "t2"]);
  });

  it("asks about one at a time while the first yes waits for a match", async () => {
    await w.person("edvin2", "Edvin Moberg");
    await sayWhichOne();
    await waiting();
    await sayWhichOne("edvin2");
    await waiting();
    await w.match("m2", ["a", "b"], { live: true });
    be(CAPTAIN);
    await show(<WaitingAnswers uid={CAPTAIN} teamId={TEAM.id} />);
    expect(screen.getAllByRole("button", { name: "Yes, it is" })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Yes, it is" })[0]!);
    await tapThere("Yes, it is");
    await screen.findByText(new RegExp(`^${TEAM.name} is playing now\\. It all goes to `));
    expect(screen.queryByRole("button", { name: "Yes, it is" })).toBeNull();
    await nothingWaitsForTheCaptain();
  });

  it("asks nobody when they run the team themselves", async () => {
    await sayWhichOne(CAPTAIN);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/players/${CAPTAIN}`));
    expect(w.matchesOf(CAPTAIN)).toEqual(["m1"]);
  });

  it("is taken back before anybody has answered, and then nothing waits for the captain", async () => {
    await sayWhichOne();
    await tapThere("Take it back");
    expect(await within(screen.getByRole("dialog")).findByRole("button", { name: "That's me" })).toBeInTheDocument();
    await nothingWaitsForTheCaptain();
  });
});

describe("Is one of these you?", () => {
  it("finds the one called like them, and not once more after a no", async () => {
    await find();
    await tap(new RegExp(`^${player}`));
    await tapThere("That's me");
    await waiting();
    await captainSays("No, someone else");
    await screen.findByText(`You said ${player} is someone else.`);

    await find();
    expect(await screen.findByText("Nobody found by your name")).toBeInTheDocument();
  });

  it("waits while the team plays, and moves when they are back after the match", async () => {
    await find();
    await tap(new RegExp(`^${player}`));
    await tapThere("That's me");
    await waiting();
    await w.match("m2", ["a", "b"], { live: true });
    await captainSays("Yes, it is");
    expect(
      await screen.findByText(`${TEAM.name} is playing now. It all goes to ${me} once that match is over.`),
    ).toBeInTheDocument();
    expect(w.matchesOf(ME)).toEqual([]);

    await w.over("m2");
    be(ME);
    await show(<MyClaims uid={ME} />);
    expect(await screen.findByText("1 match and 10 runs are yours now.")).toBeInTheDocument();
    expect(w.matchesOf(ME)).toEqual(["m1"]);
  });

  it("says why it cannot be them when both played in one match", async () => {
    await w.match("m3", [PLAYER, ME]);
    await sayWhichOne();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      `You and ${player} both played in one match, so that is someone else.`,
    );
  });
});
