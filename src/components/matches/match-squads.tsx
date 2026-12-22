"use client";

import Link from "next/link";
import { Avatar, TeamCrest } from "~/components/ds/avatar";
import { Card } from "~/components/ds/card";
import { ListCard } from "~/components/ds/list";
import { roleMark, squadRoleLine } from "~/lib/cricket";
import type { Match, MatchTeam } from "~/lib/match-types";
import { teamRef } from "./match-hero";
import { inSquadOrder } from "~/lib/player-order";

/**
 * A side's squad in squad order (a set batting order, then A to Z):
 * picture, name, role, shirt number.
 */
function Squad({ team }: { team: MatchTeam }) {
  const players = inSquadOrder(team.team_players ?? []);
  return (
    <section aria-label={`${team.name} squad`} className="space-y-2">
      <div className="flex items-center gap-2.5 px-1">
        <TeamCrest {...teamRef(team)} size="sm" />
        <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-foreground">
          {/* The team's page (not prefetched: a page of reads). */}
          <Link
            href={`/teams/${team.id}`}
            prefetch={false}
            className="rounded-sm underline-offset-2 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {team.name}
          </Link>
        </h3>
        {players.length > 0 && (
          <span className="shrink-0 text-xs text-muted-foreground">
            {players.length} players
          </span>
        )}
      </div>
      {players.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          Squad not announced yet
        </Card>
      ) : (
        <ListCard>
          {players.map((tp) => (
            <div
              key={tp.id}
              className="flex min-h-12 items-center gap-3 px-4 py-2"
            >
              <Avatar
                name={tp.user?.full_name ?? "Player"}
                src={tp.user?.avatar_url}
                size="sm"
              />
              <span className="min-w-0 flex-1">
                {/* "(c)", "(vc)", "(wk)" after the name; a line only for a
                    role the mark does not carry (M10). */}
                <span className="block truncate text-sm font-medium text-foreground">
                  {tp.user?.full_name}
                  {roleMark(tp.role_in_team)}
                </span>
                {squadRoleLine(tp.role_in_team) && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {squadRoleLine(tp.role_in_team)}
                  </span>
                )}
              </span>
              {tp.jersey_number != null && (
                <span className="shrink-0 font-score text-sm tabular-nums text-muted-foreground">
                  <span className="sr-only">Shirt number </span>#
                  {tp.jersey_number}
                </span>
              )}
            </div>
          ))}
        </ListCard>
      )}
    </section>
  );
}

/** Both squads, side by side from tablets up. */
export function MatchSquads({ match }: { match: Match }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Squad team={match.team1} />
      <Squad team={match.team2} />
    </div>
  );
}
