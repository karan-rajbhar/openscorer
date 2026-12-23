"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { ListCard, ListRow, SectionHeader } from "~/components/ds/list";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import { removePlayerFromTeam } from "~/app/teams/actions";
import { matchParts, partFigures, type MatchPart } from "~/lib/match-players";
import type { Match } from "~/lib/match-types";
import { ReplacePlayerPanel } from "./replace-player-panel";
import {
  ReplacedPlayerNotice,
  type ReplacedPlayerInfo,
} from "./replaced-player-notice";
import { byName, inSquadOrder } from "~/lib/player-order";

type EditorMatch = Pick<
  Match,
  "id" | "team1_id" | "team2_id" | "team1" | "team2" | "innings" | "club_id"
>;

interface Removing {
  teamId: string;
  teamName: string;
  userId: string;
  name: string;
}

/**
 * The match's team sheet for its scorers (Play-Cricket's Team Selection,
 * NV Play's Teams): each team's players with what they did, and Replace
 * beside each one. The choice of who really played opens under that row,
 * not in a dialog, so the player and their figures stay in view. Under
 * them, the squad players who did not play for that team, with Remove for
 * whoever runs it (`managedTeamIds`): someone added by mistake, even one
 * who played for the other side, comes off the squad here.
 */
export function MatchPlayersEditor({
  match,
  managedTeamIds = [],
}: {
  match: EditorMatch;
  /** The teams the viewer runs (creator, captain, vice-captain, club admin). */
  managedTeamIds?: readonly string[];
}) {
  const router = useRouter();
  const baseId = useId();
  const parts = useMemo(() => matchParts(match), [match]);
  const inMatch = useMemo(() => new Set(parts.map((p) => p.id)), [parts]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [replaced, setReplaced] = useState<ReplacedPlayerInfo | null>(null);
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [busy, setBusy] = useState(false);

  const askRemove =
    (team: EditorMatch["team1"]) => (userId: string, name: string) =>
      setRemoving({ teamId: team.id, teamName: team.name, userId, name });

  const remove = async (who: Removing) => {
    setBusy(true);
    try {
      const res = await removePlayerFromTeam(who.teamId, who.userId);
      if (res.error) toast.error(res.error);
      else {
        toast.success(`${who.name} removed from ${who.teamName}`);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`Remove ${removing?.name ?? "this player"} from ${removing?.teamName ?? "the team"}?`}
        description={`They leave the team's squad, for its other matches too. Their records stay as they are. A team admin can add them back.`}
        confirmLabel="Remove from team"
        cancelLabel="Keep"
        destructive
        busy={busy}
        onConfirm={() => {
          const who = removing;
          setRemoving(null);
          if (who) void remove(who);
        }}
      />
      {replaced && (
        <ReplacedPlayerNotice
          matchId={match.id}
          player={replaced}
          onClose={() => setReplaced(null)}
        />
      )}
      <p className="text-sm text-muted-foreground text-pretty">
        Recorded the wrong person? Tap Replace next to them and pick who really
        played. Their runs, wickets and catches move across; the score stays the
        same.
      </p>
      {/* The two sides next to each other on a laptop. */}
      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        {[match.team1, match.team2].map((team) => {
          // A to Z, like the squads: "first part in the match" put one
          // innings' bowlers before the other's batters, hard to scan for
          // the name to replace (the scorecard keeps the batting order).
          const teamParts = byName(
            parts.filter((p) => p.teamId === team.id),
            (p) => p.name,
          );
          return (
            <section key={team.id} className="min-w-0 space-y-3">
              <SectionHeader as="h2" title={team.name} />
              <ListCard>
                {teamParts.map((p) => {
                  const open = openId === p.id;
                  const panelId = `${baseId}-${p.id}`;
                  return (
                    <Fragment key={p.id}>
                      <ListRow
                        leading={<Avatar name={p.name} size="sm" />}
                        title={p.name}
                        subtitle={
                          <span className="tabular-nums">
                            {p.username && `@${p.username} · `}
                            {partFigures(p) || "Fielded"}
                          </span>
                        }
                        trailing={
                          <Button
                            variant={open ? "soft" : "outline"}
                            size="sm"
                            aria-expanded={open}
                            aria-controls={open ? panelId : undefined}
                            aria-label={`Replace ${p.name}`}
                            onClick={() => setOpenId(open ? null : p.id)}
                          >
                            Replace
                          </Button>
                        }
                      />
                      {open && (
                        <ReplacePlayerPanel
                          id={panelId}
                          matchId={match.id}
                          clubId={match.club_id ?? team.club_id}
                          part={p}
                          team={team}
                          inMatch={inMatch}
                          onCancel={() => setOpenId(null)}
                          onDone={(leftover) => {
                            setOpenId(null);
                            setReplaced(
                              leftover && {
                                id: p.id,
                                name: p.name,
                                teamId: team.id,
                                teamName: team.name,
                                otherMatches: leftover.otherMatches,
                              },
                            );
                            router.refresh();
                          }}
                        />
                      )}
                    </Fragment>
                  );
                })}
                {teamParts.length === 0 && (
                  <p className="px-4 py-5 text-center text-sm text-muted-foreground">
                    Nobody from {team.name} has batted, bowled or fielded yet.
                  </p>
                )}
              </ListCard>
              <DidNotPlay
                team={team}
                parts={parts}
                canRemove={managedTeamIds.includes(team.id)}
                busy={busy}
                onRemove={askRemove(team)}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}

/**
 * `team`'s squad players with no part for it in this match. One who played
 * for the other side says so: in both squads, and added to this one by
 * mistake, the usual reason to remove someone here.
 */
function DidNotPlay({
  team,
  parts,
  canRemove,
  busy,
  onRemove,
}: {
  team: EditorMatch["team1"];
  parts: readonly MatchPart[];
  canRemove: boolean;
  busy: boolean;
  onRemove: (userId: string, name: string) => void;
}) {
  const played = new Set(
    parts.filter((p) => p.teamId === team.id).map((p) => p.id),
  );
  const bench = inSquadOrder(
    (team.team_players ?? []).filter((tp) => !played.has(tp.user_id)),
  );
  if (bench.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="px-1 text-sm font-medium text-muted-foreground">
        In the squad, did not play
      </p>
      <ListCard>
        {bench.map((tp) => {
          const name = tp.user?.full_name ?? "Player";
          const elsewhere = parts.find(
            (p) => p.id === tp.user_id && p.teamId !== team.id,
          );
          return (
            <ListRow
              key={tp.user_id}
              leading={<Avatar name={name} size="sm" />}
              title={name}
              subtitle={
                elsewhere
                  ? `Played for ${elsewhere.teamName} in this match`
                  : "Did not play in this match"
              }
              trailing={
                canRemove ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    aria-label={`Remove ${name} from ${team.name}`}
                    onClick={() => onRemove(tp.user_id, name)}
                  >
                    Remove
                  </Button>
                ) : undefined
              }
            />
          );
        })}
      </ListCard>
    </div>
  );
}
