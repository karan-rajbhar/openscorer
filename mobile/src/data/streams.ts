import { useQuery, type QueryClient } from "@tanstack/react-query";
import { getClubStreamChannels } from "~/app/overlay/channel/actions";
import { getSponsorLogos } from "~/app/overlay/sponsor-actions";
import { useAuth } from "~/lib/auth";
import { createClient } from "~/lib/firebase/client";
import { MATCH_TEAM_COLUMNS } from "~/lib/firebase/team-snapshot";
import type { Sponsor } from "~/lib/firebase/types";
import type { StreamChannel } from "~/lib/overlay/channel-link";
import type { SponsorScope } from "~/lib/overlay/sponsors";
import { readMatches } from "./pages";

/** What a club's or a tournament's streams have. The server alone gives it out, and only to who runs them. */

/** Theirs to see, or "refused". Whatever else went wrong is a page that could not load. */
async function theirs<T>(asked: Promise<{ data: T | null; error: string | null }>): Promise<T | "refused"> {
  const { data, error } = await asked;
  if (data) return data;
  if (/^Only |logged in/.test(error ?? "")) return "refused";
  throw new Error(error ?? "No answer");
}

const sponsorsKey = (scope: SponsorScope, id: string) => ["app", "sponsors", scope, id];

export function useSponsors(scope: SponsorScope, id: string) {
  const { user, loading } = useAuth();
  return useQuery({ queryKey: [...sponsorsKey(scope, id), user?.id ?? null], queryFn: () => theirs(getSponsorLogos(scope, id)), enabled: !loading });
}

/** What a change answered is on the page at once. */
export const keepSponsors = (queries: QueryClient, scope: SponsorScope, id: string, list: Sponsor[]) => queries.setQueriesData({ queryKey: sponsorsKey(scope, id) }, list);

/** The links of a club's grounds, and the names of the matches that are on them. */
export interface GroundLinks { links: StreamChannel[]; names: Record<string, string> }

async function withNames(links: StreamChannel[]): Promise<GroundLinks> {
  const ids = [...new Set(links.flatMap((l) => l.match_id ?? []))];
  const matches = ids.length ? await readMatches(createClient().from("matches").select(`id, ${MATCH_TEAM_COLUMNS}`).in("id", ids)) : [];
  return { links, names: Object.fromEntries(matches.map((m) => [m.id, `${m.team1.name} v ${m.team2.name}`])) };
}

export function useClubLinks(clubId: string) {
  const { user, loading } = useAuth();
  return useQuery({
    queryKey: ["app", "club-links", clubId, user?.id ?? null],
    queryFn: async () => {
      const links = await theirs(getClubStreamChannels(clubId));
      return links === "refused" ? links : withNames(links);
    },
    enabled: !loading,
  });
}

/** A link as it is after a change: on the page at once. */
export const keepLink = (queries: QueryClient, link: StreamChannel) =>
  queries.setQueriesData<GroundLinks | "refused">({ queryKey: ["app", "club-links"] }, (was) =>
    was && was !== "refused" ? { ...was, links: was.links.map((l) => (l.id === link.id ? link : l)) } : was,
  );
