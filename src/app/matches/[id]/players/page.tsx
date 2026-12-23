import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScreenBar } from "~/components/ds/screen";
import { MatchPlayersEditor } from "~/components/matches/match-players-editor";
import { getMatch } from "~/app/matches/queries";
import { createServerClient } from "~/lib/firebase/server";
import { canManageTeam } from "~/lib/firebase/permissions";
import type { Match } from "~/lib/match-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // Not "Players": that is the players directory (N19).
  title: "Match players",
  robots: { index: false, follow: false },
};

/** Whether the signed-in user (if any) scores this match. */
async function scores(matchId: string): Promise<boolean> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return false;
    const { data } = await db.rpc<boolean>("is_match_admin", {
      p_match_id: matchId,
    });
    return data === true;
  } catch {
    return false;
  }
}

/**
 * The match's teams the signed-in user runs (may change their squads): only
 * they are offered Remove for a squad player who did not play.
 */
async function managedTeams(match: Match): Promise<string[]> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return [];
    const ids = [match.team1_id, match.team2_id].filter(Boolean);
    const runs = await Promise.all(
      ids.map((id) => canManageTeam(db, id, user.id)),
    );
    return ids.filter((_, i) => runs[i]);
  } catch {
    return [];
  }
}

/**
 * A match's players, for its scorers to replace one recorded by mistake,
 * during the match or after it. Back returns where they came from (the
 * scoring screen or the match).
 */
export default async function MatchPlayersPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [{ data }, scorer] = await Promise.all([getMatch(id), scores(id)]);
  const match = (data as Match | null) ?? null;
  if (!match) notFound();
  const managedTeamIds = scorer ? await managedTeams(match) : [];

  return (
    <div className="mx-auto max-w-2xl space-y-5 lg:max-w-5xl">
      <ScreenBar
        title="Players"
        backHref={`/matches/${id}`}
        backLabel="Back to the match"
      />
      <p className="text-balance text-center text-sm font-medium text-foreground">
        {match.title}
      </p>
      {scorer ? (
        <MatchPlayersEditor match={match} managedTeamIds={managedTeamIds} />
      ) : (
        <p className="rounded-xl bg-card p-5 text-center text-sm text-muted-foreground shadow-soft">
          Only this match&apos;s scorers can replace a player.
        </p>
      )}
    </div>
  );
}
