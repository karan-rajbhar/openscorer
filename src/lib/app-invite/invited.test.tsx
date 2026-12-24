// @vitest-environment node
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { Match } from "~/lib/match-types";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx`: the app's page needs a document, and is drawn by the React that is here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, render } = await import("@testing-library/react");

const RAVI = "ravi@example.com";
/** Who looks, what the server says of them, whether no other page lies over this one, and where they were led. */
const alone = { me: null as string | null, loading: false, scores: undefined as boolean | undefined, inFront: true };
const here = { ...alone, went: [] as string[] };

Object.assign(parts, {
  useLocalSearchParams: () => ({ id: "m1", invite: RAVI }),
  useIsFocused: () => here.inFront,
  useAuth: () => ({ user: here.me && { id: here.me, email: here.me }, loading: here.loading }),
  useMatchAdminQuery: () => ({ data: here.me ? here.scores : undefined }),
  useOtherAccount: () => ({ change: () => undefined, busy: false }),
  router: { replace: (page: string) => here.went.push(page) },
});

const APP = "../../../mobile";
for (const file of [`${APP}/node_modules/react-native`, `${APP}/node_modules/expo-router`, "@/data/use-other-account", "@/ui/button", "@/ui/card", "@/ui/go", "@/ui/text", "~/lib/auth", "~/lib/hooks/useMatchQueries"]) vi.doMock(file, () => parts);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));

const { InvitedToScore } = (await import("../../../mobile/src/invite/invited" as string)) as { InvitedToScore: ComponentType<{ match: Match }> };

/** The match's page, drawn again after each change. */
function page(status = "live") {
  const drawn = () => <InvitedToScore match={{ id: "m1", status } as Match} />;
  const { rerender, queryByTestId, container } = render(drawn());
  return {
    card: () => queryByTestId("invited") && container.textContent,
    then: (change: Partial<typeof here>) => { Object.assign(here, change); rerender(drawn()); },
  };
}

beforeEach(() => { cleanup(); Object.assign(here, alone, { went: [] }); });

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
