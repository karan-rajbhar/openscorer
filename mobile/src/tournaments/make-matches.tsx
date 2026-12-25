import { useQuery } from "@tanstack/react-query";
import { Check, Handshake } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { MoveForm } from "@/matches/move-form";
import { Tiles } from "@/scoring/ball-sheets";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { whyFailed } from "@/ui/load-state";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { rescheduleMatch } from "~/app/matches/reschedule";
import { generateTournamentFixtures } from "~/app/tournaments/actions";
import { createNextRound, previewNextRound, putThrough, type UndecidedMatch } from "~/app/tournaments/bracket-actions";
import { fixtureRulesOf, isBracketFormat, meetingsOf } from "~/app/tournaments/rules";
import { useWhen } from "~/lib/hooks/useWhen";
import { finalByHand } from "~/lib/tournament-scheduler";
import { toSend, usualWhen, type CupToPlan } from "~/lib/timetable-page";
import type { CupMatch, TournamentPage } from "@/data/tournament";
import { AfterLeague } from "./after-league";
import { MarkFinal } from "./mark-final";
import { teamsIn } from "./page";
import { fixturesToMake, stillToMeet } from "./rounds";
import { useSend } from "./send";
import { WhenFields } from "./when-fields";

const matchesOf = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

/** What its timetable goes by. */
export const cupOf = ({ tournament: t, matches }: TournamentPage): CupToPlan => ({ start: t.start_date, end: t.end_date, overs: fixtureRulesOf(t).overs_per_innings, made: matches });

/** A league's matches, all at once. */
export function FixturesView({ d, onClose }: { d: TournamentPage; onClose: () => void }) {
  const { busy, send } = useSend();
  const teams = teamsIn(d.entries);
  const { matches: n, toPlan } = fixturesToMake(teams.map((e) => e.team_id), d.matches, d.tournament);
  const left = stillToMeet(teams, d.matches, d.tournament);
  const { when, choose } = useWhen(usualWhen(toPlan, cupOf(d)));
  const { at, plan, missing } = toSend(when);
  const make = () => {
    if (at) void send("fixtures", () => generateTournamentFixtures(d.tournament.id, at, "day", plan), (_, there) => { toast.success(`${matchesOf(n)} made`); if (there) onClose(); });
  };
  if (!n) return <T c="muted">All the matches are made already. You can still add one with New match.</T>;
  return (
    <>
      <T>
        {left ?? `${matchesOf(n)}: every team against every other${meetingsOf(d.tournament.tournament_format) > 1 ? ", twice" : ""}`}.
      </T>
      <WhenFields value={when} onChange={choose} toPlan={toPlan} />
      <Button testID="make-fixtures" wide label={missing ?? `Make ${matchesOf(n)}`} disabled={Boolean(missing)} busy={busy !== null} onPress={make} />
    </>
  );
}

const UP_TO = (n: number, from: number) => Array.from({ length: Math.max(0, n - from + 1) }, (_, i) => ({ value: from + i, label: String(from + i) }));

interface WhoGoesOnOf extends ReturnType<typeof useSend> {
  tournamentId: string;
  match: UndecidedMatch;
  onClose: () => void;
}

/** Who goes on from a match that nobody won. Answered it stays: until the next match is made it can be changed. */
function WhoGoesOn({ tournamentId, match: m, busy, send, onClose }: WhoGoesOnOf) {
  const colors = useColors();
  const side = (teamIds: string[], title: string, lead: ReactNode) => {
    const chosen = teamIds.join() === m.chosen.join();
    const what = `${m.id} ${teamIds.join()}`;
    return (
      <Row
        key={what} testID={`through-${title}`} title={title} titleLines={0} lead={lead} chosen={chosen} disabled={busy !== null}
        end={busy === what ? <ActivityIndicator color={colors.brand} /> : chosen ? <Check size={20} color={colors.onSoft} /> : null}
        onPress={() => { if (!chosen) void send(what, () => putThrough(tournamentId, m.id, teamIds)); }}
      />
    );
  };
  return (
    <>
      <View>
        <T v="small" c="muted">{m.label} · {m.ended}</T>
        <T v="strong" accessibilityRole="header">{m.final ? "Who gets the cup?" : "Who goes through?"}</T>
      </View>
      <List>
        {m.teams.map((t) => side([t.id], t.name, <Crest name={t.name} short={t.short_name} url={t.logo_url} size={36} />))}
        {m.final ? side(m.teams.map((t) => t.id), "They share it", <View style={{ width: 36, alignItems: "center" }}><Handshake size={22} color={colors.mutedText} /></View>) : null}
      </List>
      {m.chosen.length ? null : <Button wide look="ghost" label="Open the match" onPress={() => { onClose(); go(`/matches/${m.id}`); }} />}
    </>
  );
}

/** The groups, a round of the knockout, or what comes after a league: seen before it is made. */
export function RoundView({ d, onClose, onTable }: { d: TournamentPage; onClose: () => void; onTable: () => void }) {
  const { id } = d.tournament;
  const league = !isBracketFormat(d.tournament.tournament_format);
  const final = finalByHand(d.tournament, d.matches);
  const { busy, send } = useSend();
  const [groupCount, setGroups] = useState(2);
  // Not chosen: the server plans with its own number, and says which.
  const [qualifiersPerGroup, setThrough] = useState<number>();
  const { data: answer, error, refetch, isFetching, isPaused } = useQuery({
    queryKey: ["app", "next-round", id, groupCount, qualifiersPerGroup],
    queryFn: () => previewNextRound(id, { groupCount, qualifiersPerGroup }),
    staleTime: 0,
    placeholderData: (before) => before,
  });
  const data = answer?.data;
  const toPlan = data?.matches ?? [];
  const { when, choose } = useWhen(usualWhen(toPlan, cupOf(d), data?.kind === "groups" ? "groups" : "knockout"));
  // Also with an answer from before: a choice that was saved since has no tick in it, and another number of groups another round.
  if (error || isPaused || answer?.error) {
    return <><T c="muted">{answer?.error ?? whyFailed(error)}</T><Button wide look="outline" label="Try again" busy={isFetching} onPress={() => void refetch()} /></>;
  }
  if (!data) return <><Bone height={56} /><Bone height={56} /><Bone height={56} /></>;
  // A server older than the app does not ask: then what it says stands.
  const asked = data.undecided ?? [];
  const through = qualifiersPerGroup ?? data.qualifiersPerGroup;
  const { at, plan, missing } = toSend(when);
  const make = () => {
    if (at) void send("round", () => createNextRound(id, { groupCount, qualifiersPerGroup: through }, at, plan), (res, there) => { toast.success(`${res.data?.label ?? "Round"}: ${matchesOf(res.data?.count ?? 0)} made`); if (there) onClose(); });
  };
  return (
    <>
      {data.needsGroupCount ? <><T v="label">How many groups</T><Tiles across={4} items={UP_TO(Math.min(8, Math.floor(data.teamCount / 2)), 2)} value={groupCount} onChange={setGroups} /></> : null}
      {data.needsQualifiers && !league ? <><T v="label">How many of each group go on</T><Tiles across={4} items={UP_TO(4, 1)} value={through} onChange={setThrough} /></> : null}
      {data.needsQualifiers && final ? <List><MarkFinal tournamentId={id} final={final} busy={busy} send={send} onClose={onClose} /></List> : null}
      {data.needsQualifiers && league ? <AfterLeague through={through} most={data.teamCount} onChange={setThrough} onTable={onTable} /> : null}
      {asked.map((m) => <WhoGoesOn key={m.id} tournamentId={id} match={m} busy={busy} send={send} onClose={onClose} />)}
      {data.message && !(asked.length > 0 && data.kind === "undecided") ? <T c="muted">{data.message}</T> : null}
      {data.matches.length > 0 ? (
        <>
          <T v="strong">{data.label}</T>
          <List>{data.matches.map((m, i) => <Row key={i} title={`${m.home} v ${m.away}`} titleLines={0} note={m.label === data.label ? null : m.label} />)}</List>
          {data.byes.length > 0 ? <T v="small" c="muted">Straight into the next round: {data.byes.join(", ")}</T> : null}
          <WhenFields value={when} onChange={choose} toPlan={toPlan} />
          <Button testID="make-round" wide label={missing ?? `Make ${matchesOf(data.matches.length)}`} busy={busy === "round"} disabled={busy !== null || isFetching || Boolean(missing)} onPress={make} />
        </>
      ) : null}
    </>
  );
}

/** Another day, time, ground or umpire for a match to come. */
export function MoveView({ match, onClose }: { match: CupMatch; onClose: () => void }) {
  const { busy, send } = useSend();
  return <MoveForm match={match} busy={busy !== null} onSave={(move) => void send("move", () => rescheduleMatch(match.id, move), (_, there) => { toast.success("Saved"); if (there) onClose(); })} />;
}
