import { useIsFocused } from "expo-router";
import { Award, Check, CirclePlay, ListOrdered, PencilLine, RotateCcw, Share2, Table2, Trophy, Undo2 } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { ClubSuggestion } from "@/matches/club-suggestion";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Press } from "@/ui/press";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { offersSuperOver, potmChoices, totalsLine, type PotmChoice } from "~/app/matches/[id]/score/after-match";
import { scorecardMatchOf } from "~/app/matches/[id]/score/scoring-views";
import { callServer } from "~/app/matches/[id]/score/screen/call-server";
import { matchSidesOf } from "~/app/matches/[id]/score/screen/match-sides";
import { useNextStep } from "~/app/matches/[id]/score/screen/use-next-step";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useSave } from "~/app/matches/[id]/score/useSave";
import { setPlayerOfTheMatch } from "~/app/matches/mutations";
import { formatMatchResult } from "~/lib/cricket";
import { NO_SIGNAL } from "./words";

/** Everybody of both squads, the best of the match first. */
function usePeople(s: LoadedScreen): PotmChoice[] {
  const { match, battingTeam, bowlingTeam, battingTeamPlayers, bowlingTeamPlayers } = s;
  return useMemo(() => {
    const of = (players: typeof battingTeamPlayers, teamName = "") =>
      players.map((p) => ({ id: p.user_id, name: p.user?.full_name ?? "Player", avatarUrl: p.user?.avatar_url, teamName }));
    const sides = matchSidesOf({ match, battingTeam, bowlingTeam, battingTeamPlayers, bowlingTeamPlayers }).sides;
    return potmChoices(scorecardMatchOf(match, sides), [...of(battingTeamPlayers, battingTeam?.name), ...of(bowlingTeamPlayers, bowlingTeam?.name)]);
  }, [match, battingTeam, bowlingTeam, battingTeamPlayers, bowlingTeamPlayers]);
}

/** The match is over: a tie to settle first, then the result and what a scorer does next. */
export function AfterMatch({ s, onShare }: { s: LoadedScreen; onShare: () => void }) {
  const [staysTied, setStaysTied] = useState(false);
  if (offersSuperOver(s.match) && s.isScorer && !staysTied) {
    return (
      <Card style={{ padding: 20, gap: 12 }}>
        <View style={{ gap: 4 }}>
          <T v="title" center accessibilityRole="header">Match tied</T>
          <T v="small" c="muted" center figures>{totalsLine(s.match)}</T>
        </View>
        <Button testID="super-over" wide label="Super over" busy={s.isProcessing} onPress={() => s.setConfirmSuperOver(true)} />
        <Button testID="stay-tied" wide look="outline" label="End as a tie" disabled={s.isProcessing} onPress={() => setStaysTied(true)} />
        {/* A tie is when a wrong ball is noticed. */}
        <Button testID="tie-fix" wide look="ghost" icon={PencilLine} label="Not a tie? Correct a ball" onPress={() => s.setShowFixMistake(true)} />
      </Card>
    );
  }
  return <Over s={s} onShare={onShare} />;
}

const STEP_ICON = { match: CirclePlay, table: ListOrdered, again: RotateCcw };

function Over({ s, onShare }: { s: LoadedScreen; onShare: () => void }) {
  const colors = useColors();
  const step = useNextStep(s, useIsFocused());
  const { match, isScorer } = s;
  const people = usePeople(s);
  const played = match.status === "completed";
  const best = people.find((p) => p.id === match.player_of_the_match_id);
  return (
    <>
      <View style={{ alignItems: "center", gap: 6, paddingTop: 10, paddingBottom: 6 }}>
        {played ? <Trophy size={26} color={colors.onSoft} /> : null}
        <T v="heading" center accessibilityRole="header">{formatMatchResult(match) || "Match over"}</T>
        <T v="small" c="muted" center figures>{totalsLine(match)}</T>
      </View>
      {best ? (
        <Press
          testID="potm"
          onPress={() => s.setShowPotmDialog(true)}
          disabled={!isScorer}
          accessibilityLabel={`Player of the match: ${best.name}, ${best.stats ?? ""}${isScorer ? ". Change" : ""}`}
          style={{ borderRadius: radius.lg, backgroundColor: colors.soft }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16 }}>
            <Avatar name={best.name} url={best.avatarUrl} size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Award size={15} color={colors.onSoft} />
                <T v="label" c="onSoft" style={{ flexShrink: 1 }}>Player of the match</T>
              </View>
              <T v="heading" numberOfLines={2}>{best.name}</T>
              {best.stats ? <T v="small" c="muted" figures>{best.stats}</T> : null}
            </View>
          </View>
        </Press>
      ) : played && isScorer && people.length > 0 ? (
        <List><Row testID="potm" icon={Award} title="Player of the match" note="Choose who it was" onPress={() => s.setShowPotmDialog(true)} /></List>
      ) : null}
      <Button testID="share-result" wide icon={Share2} label="Share the result" onPress={onShare} />
      <List>
        {step ? (
          <Row
            testID="next-step"
            icon={STEP_ICON[step.kind]}
            title={step.title}
            titleLines={0}
            note={step.note}
            noteLines={0}
            disabled={!step.path && !step.retry}
            end={step.busy ? <ActivityIndicator color={colors.primary} /> : undefined}
            onPress={() => (step.path ? go(step.path) : step.retry?.())}
          />
        ) : null}
        <Row icon={Table2} title="Scorecard" onPress={() => go(`/matches/${s.matchId}?tab=scorecard`)} />
        {played && isScorer ? (
          <Row
            testID="undo-last"
            icon={Undo2}
            title="Undo the last ball"
            note="The match goes on from before it"
            disabled={s.undoBusy}
            end={s.undoBusy ? <ActivityIndicator color={colors.primary} /> : undefined}
            onPress={() => void s.handleUndo()}
          />
        ) : null}
        {played && isScorer ? <Row testID="after-fix" icon={PencilLine} title="Correct a ball" onPress={() => s.setShowFixMistake(true)} /> : null}
      </List>
      <ClubSuggestion match={scorecardMatchOf(match, matchSidesOf(s).sides)} scorer={isScorer} />
    </>
  );
}

/** It opens a finished match again, so it is asked. */
export function SuperOverSheet({ s }: { s: LoadedScreen }) {
  const close = () => s.setConfirmSuperOver(false);
  return (
    <Sheet
      open={s.confirmSuperOver}
      onClose={close}
      title="Start a super over?"
      footer={
        <>
          <Button testID="start-super-over" wide label="Start the super over" busy={s.isProcessing} onPress={() => { close(); void s.handleStartSuperOver(); }} />
          <Button wide look="outline" label="Not now" onPress={close} />
        </>
      }
    >
      <T c="muted">One over and two wickets a side. Its result replaces the tie.</T>
    </Sheet>
  );
}

export function PotmSheet({ s }: { s: LoadedScreen }) {
  return s.showPotmDialog ? <Potm s={s} /> : null;
}
function Potm({ s }: { s: LoadedScreen }) {
  const colors = useColors();
  const people = usePeople(s);
  const [picked, setPicked] = useState<string | null>(null);
  const now = s.match.player_of_the_match_id;
  const chosen = people.find((p) => p.id === (picked ?? now)) ?? people.find((p) => p.suggested);
  const close = () => s.setShowPotmDialog(false);
  const { saving, save } = useSave(`potm:${s.matchId}`, close);
  const send = () => {
    if (!chosen) return;
    if (chosen.id === now) return close();
    save(async () => {
      const res = await callServer(() => setPlayerOfTheMatch(s.matchId, chosen.id));
      if (res.error) toast.error(res.error);
      else void s.syncFromDb();
      return !res.error;
    });
  };
  return (
    <Sheet
      open
      tall
      onClose={close}
      title="Player of the match"
      footer={<Button testID="save-potm" wide icon={Award} label={s.isOffline ? NO_SIGNAL : chosen ? `Name ${chosen.name}` : "Choose somebody"} disabled={!chosen || s.isOffline} busy={saving} onPress={send} />}
    >
      <List>
        {people.map((p) => (
          <Row
            key={p.id}
            testID={`potm-${p.name}`}
            title={p.name}
            note={[p.teamName, p.stats].filter(Boolean).join(" · ")}
            lead={<Avatar name={p.name} url={p.avatarUrl} size={36} />}
            chosen={p.id === chosen?.id}
            end={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {p.suggested ? <Chip label="Suggested" tone={p.id === chosen?.id ? "neutral" : "soft"} /> : null}
                {p.id === chosen?.id ? <Check size={20} color={colors.onSoft} /> : null}
              </View>
            }
            onPress={() => setPicked(p.id)}
          />
        ))}
      </List>
    </Sheet>
  );
}
