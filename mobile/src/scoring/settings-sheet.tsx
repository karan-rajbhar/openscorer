import { useState } from "react";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Field } from "@/ui/field";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { settingsOf, type MatchSettings } from "~/app/matches/[id]/score/match-settings";
import { callServer } from "~/app/matches/[id]/score/screen/call-server";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useSave } from "~/app/matches/[id]/score/useSave";
import { LIMITS } from "~/app/matches/create/match-setup";
import { updateMatchSettings } from "~/app/matches/mutations";
import { clubSideOptions } from "~/lib/club-side-text";
import { changedSettings, chaseOf, formatsFor, roomFor, settingsNotes } from "./settings";
import { Stepper } from "./stepper";
import { NO_SIGNAL } from "./words";

/** The overs, the wickets and the rules this match plays to, changed while it is on. */
export function SettingsSheet({ s }: { s: LoadedScreen }) {
  return s.showMatchSettingsDialog ? <Settings s={s} /> : null;
}

type Rule = { [K in keyof MatchSettings]: MatchSettings[K] extends boolean ? K : never }[keyof MatchSettings];

const WIDES_AND_NO_BALLS: [Rule, string][] = [
  ["freeHit", "Free hit after a no-ball"],
  ["wideCountsAsBallFaced", "A wide is a ball faced"],
  ["noBallCountsAsBallFaced", "A no-ball is a ball faced"],
  ["wideRunsToBatsman", "Wide runs go to the batter"],
  ["noballExtrasToBatsman", "No-ball runs go to the batter"],
];
const SELDOM: [Rule, string][] = [
  ["lastManStands", "The last batter bats on alone"],
  ["goldenBall", "A golden ball settles a tie"],
];
const MOST_BALLS = [6, 8, 10, 12];

function Settings({ s }: { s: LoadedScreen }) {
  const { match } = s;
  // As they were when this opened: another scorer may change the others meanwhile.
  const [was] = useState(() => settingsOf(match));
  const [now, setNow] = useState(was);
  const [more, setMore] = useState(false);
  const set = (change: Partial<MatchSettings>) => setNow((all) => ({ ...all, ...change }));
  const room = roomFor(match, was);
  const changed = changedSettings(was, now);
  const unsaved = Object.keys(changed).length > 0;
  const chase = chaseOf(match);
  const formats = formatsFor(match);
  const close = () => s.setShowMatchSettingsDialog(false);
  const { saving, save: send } = useSave(`settings:${match.id}`, close);
  const save = (then?: () => void) =>
    send(async () => {
      const res = await callServer(() => updateMatchSettings(match.id, changed));
      if (res.error) {
        toast.error(res.error);
        return false;
      }
      toast.success("Match settings saved");
      const read = s.syncFromDb();
      // The target's sheet starts from these overs: it opens once they are read back.
      return then ? read : true;
    }, then);
  const target = () => {
    close();
    s.setShowReviseTargetDialog(true);
  };
  const rules = (list: [Rule, string][]) => list.map(([key, title]) => <SwitchRow key={key} testID={`rule-${key}`} title={title} on={now[key]} onToggle={() => set({ [key]: !now[key] })} />);
  const most = [...new Set([...MOST_BALLS, ...(was.maxBallsPerOver ? [was.maxBallsPerOver] : [])])].sort((a, b) => a - b);
  return (
    <Sheet
      open
      tall
      onClose={close}
      title="Match settings"
      footer={
        <>
          {settingsNotes(match, changed).map((line) => <T key={line} v="small" c="warning" figures accessibilityLiveRegion="polite">{line}</T>)}
          <Button testID="save-settings" wide label={s.isOffline ? NO_SIGNAL : "Save"} busy={saving} disabled={s.isOffline || !unsaved} onPress={() => save()} />
        </>
      }
    >
      <List>
        {room.overs ? <Stepper testID="set-overs" title="Overs a side" note={now.oversPerInnings <= room.overs.min ? room.overs.why : null} one="over" value={now.oversPerInnings} min={room.overs.min} max={room.overs.max} onChange={(oversPerInnings) => set({ oversPerInnings })} /> : null}
        <Stepper testID="set-wickets" title="Wickets a side" note={now.wicketsPerInnings <= room.wickets.min ? room.wickets.why : null} one="wicket" value={now.wicketsPerInnings} min={room.wickets.min} max={room.wickets.max} onChange={(wicketsPerInnings) => set({ wicketsPerInnings })} />
        {chase ? <Row testID="set-target" title={unsaved ? "Save, then change the target" : "Change the target"} note="After rain: runs and overs of the chase alone" disabled={saving} onPress={() => (unsaved ? save(target) : target())} /> : null}
      </List>
      <SectionTitle title="Wides and no-balls" />
      <List>{rules(WIDES_AND_NO_BALLS)}</List>
      {more ? (
        <>
          <List>
            {rules(SELDOM)}
            {room.ballsPerOver ? <Stepper testID="set-balls" title="Balls in an over" one="ball" value={now.ballsPerOver} min={LIMITS.ballsPerOver.min} max={LIMITS.ballsPerOver.max} onChange={(ballsPerOver) => set({ ballsPerOver })} /> : null}
          </List>
          <Choices label="Most balls in an over, wides and no-balls included" value={String(now.maxBallsPerOver ?? "")} onChange={(v) => set({ maxBallsPerOver: v ? Number(v) : null })} items={[["", "No limit"], ...most.map((n) => [String(n), `${n} balls`] as const)]} />
          {match.club_id ? <Choices label={`Whose stats count for ${match.club?.name ?? "the club"}?`} value={now.clubSide} onChange={(v) => v && set({ clubSide: v as MatchSettings["clubSide"] })} items={clubSideOptions(match.team1?.name ?? "Team 1", match.team2?.name ?? "Team 2").map((o) => [o.value, o.label] as const)} /> : null}
          {formats.length > 0 ? <Choices label="Match format" value={now.matchFormat} onChange={(v) => v && set({ matchFormat: v })} items={formats} /> : null}
          <Field label="Match name" value={now.title} onChangeText={(title) => set({ title })} maxLength={300} autoCapitalize="words" returnKeyType="done" />
        </>
      ) : <Button testID="more-settings" look="ghost" label="More settings" onPress={() => setMore(true)} />}
    </Sheet>
  );
}
