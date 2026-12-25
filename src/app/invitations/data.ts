import type { ServerClient } from "~/lib/firebase/server-client";
import type { InvitationsRow, SourceName } from "~/lib/firebase/types";

/** Most invites a user sees on /invitations (newest first). */
export const SENT_INVITES_LIMIT = 50;

interface Named {
  id: string;
  name: string;
}

export interface SentInvite {
  id: string;
  email: string;
  status: InvitationsRow["status"];
  created_at: string | null;
  updated_at: string | null;
  accepted_by: {
    id: string;
    full_name: string | null;
    username: string | null;
  } | null;
  scorer_matches: { id: string; title: string | null }[];
  /** The tournaments they are to score every match of. */
  scorer_tournaments: Named[];
  /** The match whose stream graphics they are to run. */
  stream_match: string | null;
  /** The team they are to bid for in a tournament's auction. */
  auction_team: { team: string; tournament: { id: string; name: string } } | null;
}

/** Rows by their id. Without an id nothing is read. */
async function rowsOf<T extends { id: string }>(
  db: Pick<ServerClient, "from">,
  table: SourceName,
  columns: string,
  ids: (string | null | undefined)[],
): Promise<Map<string, T>> {
  const wanted = [...new Set(ids)].filter(Boolean) as string[];
  if (!wanted.length) return new Map();
  const { data } = await db.from(table).select(columns).in("id", wanted);
  return new Map(((data ?? []) as T[]).map((row) => [row.id, row]));
}

/**
 * Invites `uid` sent, newest first: one indexed query (invited_by +
 * created_at desc, limited), then by id who accepted, the matches and the
 * tournaments to score, and the team and the tournament of an auction. Reads
 * no more than those.
 */
export async function listSentInvitations(
  db: Pick<ServerClient, "from">,
  uid: string,
  limit = SENT_INVITES_LIMIT,
): Promise<SentInvite[]> {
  const { data, error } = await db
    .from("invitations")
    .select(
      "id, email, status, accepted_by, scorer_match_ids, scorer_tournament_ids, streamer_match_ids, auction_owner_keys, created_at, updated_at",
    )
    .eq("invited_by", uid)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const invites = (data ?? []) as InvitationsRow[];

  const auctions = invites.map((i) => i.auction_owner_keys?.[0]?.split("|"));
  const [userById, matchById, tournamentById, teamById] = await Promise.all([
    rowsOf<NonNullable<SentInvite["accepted_by"]>>(
      db,
      "users",
      "id, full_name, username",
      invites.map((i) => i.accepted_by),
    ),
    rowsOf<SentInvite["scorer_matches"][number]>(
      db,
      "matches",
      "id, title",
      invites.flatMap((i) => i.scorer_match_ids ?? []),
    ),
    rowsOf<Named>(
      db,
      "tournaments",
      "id, name",
      [
        ...auctions.map((of) => of?.[0]),
        ...invites.flatMap((i) => i.scorer_tournament_ids ?? []),
      ],
    ),
    rowsOf<Named>(
      db,
      "teams",
      "id, name",
      auctions.map((of) => of?.[1]),
    ),
  ]);
  const auctionTeam = ([tournamentId, teamId]: string[] = []) => {
    const tournament = tournamentById.get(tournamentId ?? "");
    const team = teamById.get(teamId ?? "")?.name;
    return tournament && team ? { team, tournament } : null;
  };

  return invites.map((i, at) => ({
    id: i.id,
    email: i.email,
    status: i.status,
    created_at: i.created_at,
    updated_at: i.updated_at,
    accepted_by: i.accepted_by
      ? (userById.get(i.accepted_by) ?? {
          id: i.accepted_by,
          full_name: null,
          username: null,
        })
      : null,
    scorer_matches: (i.scorer_match_ids ?? []).map(
      (id) => matchById.get(id) ?? { id, title: null },
    ),
    scorer_tournaments: (i.scorer_tournament_ids ?? []).flatMap(
      (id) => tournamentById.get(id) ?? [],
    ),
    stream_match: i.streamer_match_ids?.[0] ?? null,
    auction_team: auctionTeam(auctions[at]),
  }));
}
