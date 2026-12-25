// @vitest-environment node
import { useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { Match } from "~/lib/match-types";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, render } = await import("@testing-library/react");

const RAVI = "ravi@example.com";
/** Who looks, what the server says of them, whether no other page lies over this one, and where they were led. */
const alone = { me: null as string | null, loading: false, scores: undefined as boolean | undefined, organiser: undefined as boolean | undefined, inFront: true };
let here = { ...alone, went: [] as string[] };
/** Whoever asks for one of these hears of a change: the page need not be drawn again for it. */
const ears = new Set<() => void>();
const listen = (ear: () => void) => { ears.add(ear); return () => void ears.delete(ear); };
const useHere = () => useSyncExternalStore(listen, () => here);

Object.assign(parts, {
  useLocalSearchParams: () => ({ id: "m1", invite: RAVI }),
  useIsFocused: () => useHere().inFront,
  useAuth: () => { const { me, loading } = useHere(); return { user: me && { id: me, email: me }, loading }; },
  useMatchAdminQuery: () => { const { me, scores } = useHere(); return { data: me ? scores : undefined }; },
  useViewerQuery: () => { const { me, organiser } = useHere(); return { data: me && organiser !== undefined ? { organiser } : undefined }; },
  useOtherAccount: () => ({ change: () => undefined, busy: false }),
  router: { replace: (page: string) => here.went.push(page) },
});

const APP = "../../../mobile";
for (const file of [`${APP}/node_modules/react-native`, `${APP}/node_modules/expo-router`, "@/data/tournament", "@/data/use-other-account", "@/ui/button", "@/ui/card", "@/ui/go", "@/ui/text", "~/lib/auth", "~/lib/hooks/useMatchQueries"]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

interface Cards {
  InvitedToScore: ComponentType<{ match: Match }>;
  InvitedToScoreAll: ComponentType<{ tournament: { id: string; status: string; scorer_ids?: string[] }; onIn: () => void }>;
}
const { InvitedToScore, InvitedToScoreAll } = (await import("../../../mobile/src/invite/invited" as string)) as Cards;

/** The match's page, and what changes under it. */
function page(status = "live") {
  return drawn(<InvitedToScore match={{ id: "m1", status } as Match} />);
}
function drawn(what: ReactNode) {
  const { queryByTestId, container } = render(what);
  return {
    card: () => queryByTestId("invited") && container.textContent,
    then: (change: Partial<typeof here>) => act(() => { here = { ...here, ...change }; for (const ear of ears) ear(); }),
  };
}

beforeEach(() => { cleanup(); here = { ...alone, went: [] }; });

describe("a scorer's invitation, on the match page of the app", () => {
  it("goes on to scoring once they are signed in and back here, and only once", () => {
    const { card, then } = page();
    expect(card()).toContain("You are invited to score this match");
    // The server still lets them in while the sign-in page is open.
    then({ inFront: false });
    then({ me: RAVI });
    expect(here.went).toEqual([]);
    then({ inFront: true, scores: true });
    expect(here.went).toEqual(["/matches/m1/score"]);
    then({ inFront: false });
    then({ inFront: true });
    expect(here.went).toHaveLength(1);
    expect(card()).toBeNull();
  });

  it("leads nobody anywhere who was signed in with that email already", () => {
    Object.assign(here, { me: RAVI, scores: false });
    expect(page().card()).toBeNull();
    expect(here.went).toEqual([]);
  });

  it("is said only once it is known who looks, and that they may not score", () => {
    here.loading = true;
    const { card, then } = page();
    expect(card()).toBeNull();
    then({ loading: false, me: "noor@example.com" });
    expect(card()).toBeNull();
    then({ scores: false });
    expect(card()).toContain(`This invitation is for ${RAVI}`);
    then({ scores: true });
    expect(card()).toBeNull();
    expect(here.went).toEqual([]);
  });

  it.each(["completed", "abandoned"])("is not said of a match that is %s", (status) => {
    expect(page(status).card()).toBeNull();
  });
});

describe("the invitation to score all of a tournament, on its page in the app", () => {
  const cup = (of: { status?: string; scorer_ids?: string[] } = {}) =>
    drawn(<InvitedToScoreAll tournament={{ id: "t1", status: "ongoing", ...of }} onIn={() => here.went.push("its matches")} />);

  it("goes on to its matches once they are signed in and back here", () => {
    const { card, then } = cup();
    expect(card()).toContain("You are invited to score this tournament");
    then({ inFront: false });
    then({ me: RAVI });
    expect(here.went).toEqual([]);
    then({ inFront: true, organiser: false });
    expect(here.went).toEqual(["its matches"]);
    expect(card()).toBeNull();
  });

  it("is said to somebody else only once it is known that they do not score it", () => {
    here.me = "noor@example.com";
    const { card, then } = cup();
    expect(card()).toBeNull();
    then({ organiser: false });
    expect(card()).toContain(`This invitation is for ${RAVI}`);
    // Who sent it looks at it too.
    then({ organiser: true });
    expect(card()).toBeNull();
    cleanup();
    then({ organiser: false });
    expect(cup({ scorer_ids: ["noor@example.com"] }).card()).toBeNull();
  });

  it("is not said of one that is over", () => {
    expect(cup({ status: "completed" }).card()).toBeNull();
  });
});
