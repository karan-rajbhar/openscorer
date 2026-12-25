import { keepPreviousData, useQuery, type QueryClient } from "@tanstack/react-query";
import { callAction } from "@/bridge/call-action";
import { hasEnded } from "@/matches/more";
import type { OnLinks } from "@/streams/links";
import { searchScorers } from "~/app/matches/mutations";
import { getMatchStreamers } from "~/app/matches/streamers";
import { getClubStreamChannels, getStreamChannelsForMatch } from "~/app/overlay/channel/actions";
import { getMatchSponsors, getSponsorLogos } from "~/app/overlay/sponsor-actions";
import { useAuth } from "~/lib/auth";
import { LATE_AFTER_MS } from "~/lib/dates";
import { createClient } from "~/lib/firebase/client";
import { MATCH_TEAM_COLUMNS } from "~/lib/firebase/team-snapshot";
import type { Sponsor } from "~/lib/firebase/types";
import type { StreamChannel } from "~/lib/overlay/channel-link";
import type { SponsorScope } from "~/lib/overlay/sponsors";
import { readTables } from "~/lib/overlay/tables";
import { MATCH_COLUMNS, readMatches } from "./pages";

/** What a club's or a tournament's streams have. The server alone gives it out, and only to who runs them. */

/** Theirs to see, or "refused". Whatever else went wrong is a page that could not load. */
async function theirs<T>(asked: Promise<{ data: T | null; error: string | null }>): Promise<T | "refused"> {
  const { data, error } = await asked;
  if (data) return data;
  if (/^Only |logged in/.test(error ?? "")) return "refused";
  throw new Error(error ?? "No answer");
}

async function answered<T>(asked: Promise<{ data: T | null; error: string | null }>): Promise<T> {
  const { data, error } = await asked;
  if (error || !data) throw new Error(error ?? "No answer");
  return data;
}

const sponsorsKey = (scope: SponsorScope, id: string) => ["app", "sponsors", scope, id];

export function useSponsors(scope: SponsorScope, id: string) {
  const { user, loading } = useAuth();
  return useQuery({ queryKey: [...sponsorsKey(scope, id), user?.id ?? null], queryFn: () => theirs(getSponsorLogos(scope, id)), enabled: !loading });
}

/** Those a match's stream shows: its tournament's, else its club's. */
export const useMatchSponsors = (matchId: string) => useQuery({ queryKey: ["app", "sponsors", "match", matchId], queryFn: () => getMatchSponsors(matchId) });

/** What a change answered is on the page at once. */
export const keepSponsors = (queries: QueryClient, scope: SponsorScope, id: string, list: Sponsor[]) => queries.setQueriesData({ queryKey: sponsorsKey(scope, id) }, list);

/** Links of grounds, and the matches that are on them. */
export interface GroundLinks { links: StreamChannel[]; matches: OnLinks }

async function withMatches(links: StreamChannel[]): Promise<GroundLinks> {
  const ids = [...new Set(links.flatMap((l) => l.match_id ?? []))];
  const on = ids.length ? await readMatches(createClient().from("matches").select(`id, status, ${MATCH_TEAM_COLUMNS}`).in("id", ids)) : [];
  return { links, matches: Object.fromEntries(on.map((m) => [m.id, { name: `${m.team1.name} v ${m.team2.name}`, ended: hasEnded(m) }])) };
}

/** `of` a club: all its links. Of a match: those it may be put on, its club's and one's own. */
export function useGroundLinks(of: "club" | "match", id: string) {
  const { user, loading } = useAuth();
  return useQuery({
    queryKey: ["app", "ground-links", of, id, user?.id ?? null],
    queryFn: async () => {
      const links = await theirs(of === "club" ? getClubStreamChannels(id) : getStreamChannelsForMatch(id));
      return links === "refused" ? links : withMatches(links);
    },
    enabled: !loading,
  });
}

/** A link as it is after a change, with the match that is on it now: on the page at once. */
export const keepLink = (queries: QueryClient, link: StreamChannel, on: OnLinks = {}) =>
  queries.setQueriesData<GroundLinks | "refused">({ queryKey: ["app", "ground-links"] }, (was) =>
    was && was !== "refused" ? { matches: { ...was.matches, ...on }, links: was.links.map((l) => (l.id === link.id ? link : l)) } : was,
  );

/** What a club may put on a link: its matches that are on, then the next ones. */
export const useClubFixtures = (clubId: string) => useQuery({
  queryKey: ["app", "club-fixtures", clubId],
  queryFn: async () => {
    const matches = (status: string) => createClient().from("matches").select(MATCH_COLUMNS).eq("club_id", clubId).eq("status", status);
    const soon = new Date(Date.now() - LATE_AFTER_MS).toISOString();
    return (await Promise.all([readMatches(matches("live")), readMatches(matches("scheduled").gte("scheduled_at", soon).order("scheduled_at").limit(10))])).flat();
  },
});

const codeOf = callAction("overlay", "getLinkCode") as (link: string) => Promise<{ data: string[] | null; error: string | null }>;

/** A link as a code to scan: asked for with the page, so that a tap shows it at once. */
export const useLinkCode = (link: string) => useQuery({ queryKey: ["link-code", link], queryFn: () => answered(codeOf(link)), staleTime: Infinity });

/** The table, the leaders and the next match: only so that their keys say when there is nothing in them. Not there, those are simply offered. */
export const useTables = ({ id, tournament_id }: { id: string; tournament_id?: string | null }) =>
  useQuery({ queryKey: ["app", "stream-tables", id], queryFn: () => readTables(id), enabled: Boolean(tournament_id), staleTime: 5 * 60_000, retry: false });

/** Who runs the graphics of a match's stream besides its scorers. */
export const useStreamers = (matchId: string) => useQuery({ queryKey: ["app", "streamers", matchId], queryFn: () => answered(getMatchStreamers(matchId)) });

/** Those who can sign in, by the beginning of a name. */
export const useFoundPeople = (name: string) => useQuery({ queryKey: ["app", "searchScorers", name], queryFn: () => answered(searchScorers(name)), enabled: name.length > 0, placeholderData: keepPreviousData });
