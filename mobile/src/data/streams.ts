import { useQuery, type QueryClient } from "@tanstack/react-query";
import { getSponsorLogos } from "~/app/overlay/sponsor-actions";
import { useAuth } from "~/lib/auth";
import type { Sponsor } from "~/lib/firebase/types";
import type { SponsorScope } from "~/lib/overlay/sponsors";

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
