import { NavigationBar } from "expo-navigation-bar";
import { Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { CircleAlert, Ellipsis, Lock, Trophy } from "lucide-react-native";
import { useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "@/bridge/toast";
import { AbandonSheet, EndInningsSheet, PenaltySheet, RetireSheet, TargetSheet, ToolsSheet, UnsavedSheet } from "@/scoring/tool-sheets";
import { AfterMatch, PotmSheet, SuperOverSheet } from "@/scoring/after-match";
import { Banners, Refused } from "@/scoring/banners";
import { Board, Crease } from "@/scoring/board";
import { BreakSheet, DrawSheet } from "@/scoring/break-sheet";
import { EditBallSheet, WicketSheet } from "@/scoring/ball-sheets";
import { FixSheet } from "@/scoring/fix-sheets";
import { useLockScreenScore } from "@/live/use-lock-screen";
import { Keypad } from "@/scoring/keypad";
import { RainSheet, type Stopped } from "@/scoring/rain-sheet";
import { useOtherScorer } from "@/scoring/other-scorer";
import { BattersSheet, BowlerSheet, TossSheet } from "@/scoring/pick-sheets";
import { SaveState } from "@/scoring/save-state";
import { ScorersSheet } from "@/scoring/scorers-sheet";
import { chaseOf } from "@/scoring/settings";
import { SettingsSheet } from "@/scoring/settings-sheet";
import { ShotQuestion, useAsksWhere } from "@/scoring/shot-question";
import { SquadSheet } from "@/scoring/squad-sheet";
import { openShare } from "@/matches/match-sheet-store";
import { useRememberScoring } from "@/shortcuts/scoring-now";
import { Held } from "@/streams/held";
import { Button, IconButton } from "@/ui/button";
import { go } from "@/ui/go";
import { Bone, Empty } from "@/ui/states";
import { SunlightColors, useColors } from "@/ui/theme";
import { TAKING_BACK } from "~/app/matches/[id]/score/saving/undo-notice";
import { useScoringScreen, type LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { freeHitsOn } from "~/lib/free-hit";

export default function ScorePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const s = useScoringScreen();
  useRememberScoring(s);
  if (s.match && s.isAuthorized !== false) return <SunlightColors value={s.sunlightMode}><Scoring s={s as LoadedScreen} /></SunlightColors>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {s.loading || s.authLoading ? (
        <View style={{ padding: 16, gap: 14 }}><Bone height={190} /><Bone height={150} /><Bone height={250} /></View>
      ) : s.match ? (
        <>
          <Empty icon={Lock} title="You cannot score this match" note="Ask the person who started it to add you as a scorer." action={s.user ? "See the match" : "Sign in"} onAction={() => go(s.user ? `/matches/${id}` : "/sign-in")} />
          <View style={{ alignItems: "center" }}><SaveState s={s as LoadedScreen} /></View>
          <UnsavedSheet s={s as LoadedScreen} />
        </>
      ) : (
        <Empty icon={CircleAlert} title="The match did not open" note={s.error ?? "Check your connection and try again."} action="Try again" onAction={() => void s.syncFromDb()} />
      )}
    </View>
  );
}

/** A dark clock, battery and buttons on the white page, on a dark phone too. Taken away, those of the root layout are back. */
const SunlightBars = () => <><StatusBar style="dark" /><NavigationBar style="dark" /></>;

function Scoring({ s }: { s: LoadedScreen }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const [tools, setTools] = useState(false);
  const [scorers, setScorers] = useState(false);
  const [rain, setRain] = useState<Stopped | null>(null);
  // A page opened from here lies over this one, in the phone's own colours.
  const inFront = useIsFocused();
  const asksWhere = useAsksWhere(s);
  const { match } = s;
  const live = match.status === "live";
  const keypad = live && s.isScorer;
  const over = match.status === "completed" || match.status === "abandoned";
  // The chase is over, from here or from another phone: an undo does not bring the sheet back.
  if (rain && !chaseOf(match)) setRain(null);
  const swap = () => {
    if (s.strikerId && s.nonStrikerId) {
      void s.handleConfirmBatsmen(s.nonStrikerId, s.strikerId).then((r) => r.error && toast.error(r.error));
    }
  };
  // One reason at a time, and none the banner above already gives.
  const waiting = s.takingBack ? TAKING_BACK : s.awaitingServer && s.isScoringDisabled ? "Saving the last ball…" : null;
  useLockScreenScore(s);
  useOtherScorer(s);
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {Platform.OS === "android" && s.sunlightMode && inFront ? <SunlightBars /> : null}
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          title: `${match.team1?.short_name || match.team1?.name} v ${match.team2?.short_name || match.team2?.name}`,
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <SaveState s={s} />
              <IconButton icon={Ellipsis} label="Match tools" onPress={() => setTools(true)} />
            </View>
          ),
        }}
      />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: keypad ? 12 : inset.bottom + 12, gap: 12, width: "100%", maxWidth: 640, alignSelf: "center" }}>
        <Board s={s} />
        <Refused s={s} />
        {s.isScorer ? <Held matchId={match.id} /> : null}
        {over ? (
          <AfterMatch s={s} onShare={() => openShare(match)} />
        ) : match.status === "scheduled" ? (
          <Empty icon={Trophy} title="Ready to start" note="Record the toss, then choose who opens." action="Record the toss" onAction={() => s.setTossDialogDismissed(false)} />
        ) : (
          <>
            <Banners s={s} />
            {!s.atInningsBreak && !s.nobodyComesIn && <Crease s={s} />}
            {s.undoNotice?.canRedo && !s.undoNotice.pending && s.isScorer ? <Button look="soft" label="Put the ball back" testID="redo" onPress={() => void s.handleRedo()} /> : null}
          </>
        )}
      </ScrollView>
      {keypad ? <ShotQuestion s={s} covered={!inFront || tools || scorers || s.scoringKeyboardSuppressed} /> : null}
      {keypad && (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, paddingBottom: Math.max(inset.bottom, 10) }}>
          <View style={{ width: "100%", maxWidth: 640, alignSelf: "center" }}>
            <Keypad
              onScore={(runs, extra) => void s.onScore(runs, extra, undefined, asksWhere(runs))}
              onWicket={s.openWicketDialog}
              onUndo={() => void s.handleUndo()}
              onSwapEnds={s.batsAlone ? undefined : swap}
              disabled={s.isScoringDisabled}
              undoDisabled={s.undoBusy}
              freeHitsOn={freeHitsOn(match)}
              waiting={waiting}
            />
          </View>
        </View>
      )}
      <TossSheet s={s} />
      <BattersSheet s={s} />
      <BowlerSheet s={s} />
      <WicketSheet s={s} />
      <EditBallSheet s={s} />
      <FixSheet s={s} />
      <EndInningsSheet s={s} />
      <RetireSheet s={s} />
      <PenaltySheet s={s} />
      <TargetSheet s={s} onRain={setRain} />
      {rain ? <RainSheet s={s} {...rain} onClose={() => setRain(null)} /> : null}
      <AbandonSheet s={s} onRain={setRain} />
      <UnsavedSheet s={s} />
      <SuperOverSheet s={s} />
      <BreakSheet s={s} />
      <DrawSheet s={s} />
      <PotmSheet s={s} />
      <SettingsSheet s={s} />
      <SquadSheet s={s} />
      <ScorersSheet s={s} open={scorers} onClose={() => setScorers(false)} />
      <ToolsSheet s={s} open={tools} onClose={() => setTools(false)} onRain={() => setRain({})} onShare={() => openShare(match)} onScorers={() => setScorers(true)} />
    </View>
  );
}
