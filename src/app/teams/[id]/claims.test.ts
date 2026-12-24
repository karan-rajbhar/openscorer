import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Suspense, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: vi.fn(),
  useRouter: vi.fn(),
}));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));
const playersWithoutAccount = vi.hoisted(() => vi.fn());
vi.mock("~/app/players/claims", () => ({ playersWithoutAccount }));

import { nils } from "~/components/claims/examples";
import { MyClaims } from "~/components/claims/my-claims";
import { SignInToAnswer, WaitingAnswers } from "~/components/claims/waiting-answers";
import { WhichOne } from "~/components/claims/which-one";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { findElements } from "~/test/find-elements";
import TeamPage from "./page";

const seed = JSON.parse(
  readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8"),
) as Record<string, Doc[]>;
const team = seed.teams![0]!;

async function open(viewer: string | null, me?: string, yes?: string) {
  state.client = serverClientFor({
    ds: new MemoryDataSource(seed),
    db: null,
    getUser: async () =>
      viewer ? ({ id: viewer, email: null, phone: null, user_metadata: {} } as never) : null,
  });
  return TeamPage({
    params: Promise.resolve({ id: team.id }),
    searchParams: Promise.resolve({ tab: "squad", ...(me && { me }), ...(yes && { yes }) }),
  });
}

/** "Which one are you?" is read while the rest of the page is there. */
async function whichOne(tree: ReactNode) {
  const [late] = findElements(tree, Suspense as unknown as (p: { children?: ReactNode }) => ReactNode);
  if (!late) return null;
  const { type, props } = late.props.children as ReactElement;
  return (type as (p: unknown) => Promise<ReactElement | null>)(props);
}

beforeEach(() => {
  playersWithoutAccount.mockReset();
  playersWithoutAccount.mockResolvedValue({ data: [nils], error: null });
});

describe("a team's squad", () => {
  it("reads who has no account only for who comes by the link for the group", async () => {
    expect(await whichOne(await open(null))).toBeNull();
    expect(playersWithoutAccount).not.toHaveBeenCalled();

    const asked = await whichOne(await open(null, "1"));
    expect(playersWithoutAccount).toHaveBeenCalledWith(team.id);
    const [question] = findElements(asked, WhichOne);
    expect(question!.props).toEqual({ team: { id: team.id, name: team.name }, inSquad: false, players: [nils] });

    // One of the squad has a place in it already.
    const member = seed.team_players!.find((p) => p.team_id === team.id)!;
    const [known] = findElements(await whichOne(await open(String(member.user_id), "1")), WhichOne);
    expect(known!.props).toMatchObject({ inSquad: true });
  });

  it("says there how it stands with whom they said they are, and nowhere else on it", async () => {
    expect(findElements(await open("u1", "1"), MyClaims).map((e) => e.props)).toEqual([{ uid: "u1" }]);
    expect(findElements(await open("u1"), MyClaims)).toHaveLength(0);
    expect(findElements(await open(null, "1"), MyClaims)).toHaveLength(0);
  });

  it("says when it could not be read", async () => {
    playersWithoutAccount.mockResolvedValue({ data: null, error: "Try again." });
    const failed = (await whichOne(await open(null, "1"))) as ReactElement<{ role: string; children: string }>;
    expect(failed.props).toMatchObject({ role: "alert", children: "Try again." });
  });

  it("shows what waits for an answer to whoever runs the team, and nobody else", async () => {
    const captain = String(team.captain_id);
    expect(findElements(await open(captain), WaitingAnswers).map((e) => e.props)).toEqual([
      { uid: captain, teamId: team.id },
    ]);
    expect(findElements(await open("somebody"), WaitingAnswers)).toHaveLength(0);
    expect(findElements(await open(null), WaitingAnswers)).toHaveLength(0);
  });

  it("has a way in for a captain by the reminder whom the server does not know", async () => {
    const captain = String(team.captain_id);
    expect(findElements(await open(null, undefined, "1"), SignInToAnswer).map((e) => e.props)).toEqual([{ teamId: team.id }]);
    expect(findElements(await open(captain, undefined, "1"), SignInToAnswer)).toHaveLength(0);
    expect(findElements(await open(null), SignInToAnswer)).toHaveLength(0);
  });
});
