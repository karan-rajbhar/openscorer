import { keepPreviousData, useQuery, type QueryClient } from "@tanstack/react-query";
import { claimsToAnswer, findMyself, myClaims, playersWithoutAccount, readPlayerLink, takePlayerLink, whoTheyBecame } from "~/app/players/claims";
import { useAuth } from "~/lib/auth";
import type { Answer, ClaimToAnswer, MyClaim, NamedPlayer } from "~/lib/claims/types";
import { inTime } from "../claims/claims";
import { drop, isOver, keepAll, keepFound, keptOf, offered, useKept } from "../claims/kept";
import { readListsAgain, SLOW_MS } from "./list-query";

/**
 * What "This is me" asks the server. None of it is under "app": what one
 * changes in a team or a club changes none of it, and would have it asked
 * again each time.
 */

async function dataOf<T>(asked: Promise<Answer<T>>): Promise<T> {
  const answer = await asked;
  if (answer.error !== null) throw new Error(answer.error);
  return answer.data;
}

/** A part of a page that is not there when it cannot be had: asked again when the page is next looked at, not every half minute. */
const QUIET = { retry: false, refetchInterval: false, refetchOnWindowFocus: false } as const;

/**
 * Who waits for the answer of whoever is signed in: of one team, or of all
 * they run. Home asks for all, every few minutes at most. A team's own page
 * asks each time they come back to it: a reminder leads there.
 */
export function useToAnswer(on: boolean, teamId: string | null = null) {
  const uid = useAuth().user?.id ?? "";
  return useQuery({
    queryKey: ["to-answer", uid, teamId],
    queryFn: () => dataOf(claimsToAnswer(teamId)),
    enabled: on && Boolean(uid),
    ...QUIET,
    ...(teamId ? { refetchOnWindowFocus: "always" as const } : { staleTime: SLOW_MS }),
  });
}

/** Whoever has just answered does not wait longer than this to hear what became of it. */
const LOOK_UP_MS = 5_000;

/**
 * Those that still wait for an answer, after one that nobody heard back
 * about: it may have got there all the same. Null: it cannot be told, as a
 * list was not read since (it may be the one that has it), or none is there.
 */
export async function stillToAnswer(queries: QueryClient, uid: string): Promise<string[] | null> {
  const lists = { queryKey: ["to-answer", uid] };
  await inTime(queries.invalidateQueries(lists), LOOK_UP_MS);
  const shown = queries.getQueryCache().findAll({ ...lists, type: "active" });
  if (!shown.length || shown.some((list) => list.isStale())) return null;
  return shown.flatMap((list) => (list.state.data as ClaimToAnswer[]).map((c) => c.id));
}

/** Somebody waits for that yes: sooner than other lists. */
export const MINE_MS = 60_000;

/**
 * So often it is asked again by itself, and for so long after "That's me":
 * whoever has to say yes may stand beside them. No longer, as each look costs
 * reads for every team of that player.
 */
const LOOK_EVERY_MS = 20_000;
const LOOK_FOR_MS = 3 * 60_000;

/** (Nor by a clock that is behind, which would look for as long as that.) */
const justAsked = ({ state, askedAt }: MyClaim) => state === "asked" && Math.abs(Date.now() - Date.parse(askedAt)) < LOOK_FOR_MS;

/**
 * How one's own "That's me" stand. The phone's copy is what is shown. The
 * server is asked only while one of them is open, by the page `inFront`;
 * `always`: on the page for it, as one may have been made on the website.
 */
export function useMyClaims(inFront: boolean, always = false) {
  const uid = useAuth().user?.id ?? "";
  const { mine } = useKept(uid);
  const query = useQuery({
    queryKey: ["my-claims", uid],
    queryFn: async ({ client }) => {
      const asked = keptOf(uid).mine.map((c) => c.id);
      const said = await dataOf(myClaims());
      if (keepAll(uid, said, asked)) void readListsAgain(client, "matchDetail");
      return said;
    },
    enabled: inFront && Boolean(uid) && (always || mine.some((c) => !isOver(c))),
    ...QUIET,
    staleTime: MINE_MS,
    // The yes comes while they are in another app, or look at this.
    refetchOnWindowFocus: "always",
    refetchInterval: () => (keptOf(uid).mine.some(justAsked) ? LOOK_EVERY_MS : false),
  });
  return { mine, query };
}

/** By itself it is asked once a day: a scorer may have added them since. */
export const DAY_MS = 24 * 60 * 60_000;

/** Players without an account who are called like them. The phone's copy is what is shown. */
export const calledLikeMe = (uid: string) => ({
  queryKey: ["called-like-me", uid],
  queryFn: async () => {
    const found = await dataOf(findMyself());
    keepFound(uid, found);
    return found;
  },
  initialData: () => (keptOf(uid).foundAt ? keptOf(uid).found : undefined),
  initialDataUpdatedAt: () => keptOf(uid).foundAt,
  staleTime: DAY_MS,
  ...QUIET,
});

/**
 * Who they may be, for Home: asked until it is answered, as who has just become
 * one of two is in a team by then. `look`: they are looked for, once on each
 * phone: who signed in on a slow line, or before there was this.
 */
export function useWhoIMayBe(uid: string, look: boolean): NamedPlayer[] {
  const kept = useKept(uid);
  useQuery({ ...calledLikeMe(uid), enabled: look && !kept.foundAt });
  return offered(kept);
}

/** Signed in or not: one taps one's name first. */
export const useWithoutAccount = (teamId: string, on: boolean) =>
  useQuery({ queryKey: ["without-account", teamId], queryFn: () => dataOf(playersWithoutAccount(teamId)), enabled: on });

/** Whose page an old link to a player leads to by now. `gone`: nobody was found there. */
export function useWhoTheyBecame(ref: string, gone: boolean) {
  const uid = useAuth().user?.id;
  return useQuery({
    queryKey: ["became", ref],
    queryFn: async ({ client }) => {
      const who = await whoTheyBecame(ref);
      // Theirs by now, of which their own list has not heard: it would say that it waits.
      if (who && who === uid) void client.invalidateQueries({ queryKey: ["my-claims", uid] });
      return who;
    },
    enabled: gone,
  });
}

/** What a player's own link opens on; when it is theirs already, with how it stands. */
export function useOpenedLink(token: string) {
  const { user, loading } = useAuth();
  const uid = user?.id ?? "";
  return useQuery({
    // The secret stands last: the error log is told the first part of a key.
    queryKey: ["player-link", uid, token],
    queryFn: async ({ client }) => {
      const link = await dataOf(readPlayerLink(token));
      const claim = link.state === "yours" ? await dataOf(takePlayerLink(token)) : null;
      if (claim && keepAll(uid, [claim], [])) void readListsAgain(client, "matchDetail");
      // They were told no before. A link made since asks once more, and the old card has no button for that.
      const no = link.state === "open" && keptOf(uid).mine.find((c) => c.state === "refused" && c.player.id === link.player?.id);
      if (no) drop(uid, no.id);
      return { link, claim };
    },
    enabled: !loading,
    // Back from signing in, who it is about stays on screen.
    placeholderData: keepPreviousData,
  });
}
