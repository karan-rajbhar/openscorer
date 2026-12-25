import { CloudRain, CupSoda, Eraser, Hand, MessageSquareText } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { useSending } from "@/data/use-sending";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Bone } from "@/ui/states";
import { useColors } from "@/ui/theme";
import { AT_THE_GROUND, noticeOn, runningText, runText, showNotice, stopText } from "./on-air";
import type { Desk } from "./use-desk";

export const WORDS = "Your own words";
export const RUNNING = "Running text";
const HOLD = "Hold the score";
const CLEAR = "Clear the graphics";
const ICON = { drinks: CupSoda, rain_delay: CloudRain };
const TAP = "On the stream now. Tap to take it off";

/** As high as what comes in its place. */
export const OnStreamBone = () => <Bone height={410} />;

/** While the match is on: the way to the remote (`children`), and the few things a scorer shows or takes off with one tap. */
export function OnStream({ desk: { now, loaded, down, sending, tell }, onWords, children }: { desk: Desk; onWords: () => void; children: ReactNode }) {
  const colors = useColors();
  if (!loaded) return down ? null : <OnStreamBone />;
  const on = noticeOn(now);
  const hold = Boolean(now?.scene.hold);
  const wait = (label: string) => (sending === label ? <ActivityIndicator color={colors.brand} /> : undefined);
  const takeOff = (label: string) => void tell({ type: "HIDE_STRAP" }, label);
  return (
    <>
      <SectionTitle title="On the stream now" />
      <List>
        {children}
        {AT_THE_GROUND.map(({ type, label }) => {
          const chosen = on?.type === type;
          return <Row key={type} testID={`notice-${type}`} icon={ICON[type]} title={label} note={chosen ? TAP : null} chosen={chosen} end={wait(label)} onPress={() => (chosen ? takeOff(label) : void tell(showNotice(type), label))} />;
        })}
        <Row testID="notice-words" icon={MessageSquareText} title={WORDS} note={on?.type === "custom" ? `"${on.title}" ${TAP}` : "Such as: Play resumes at 3:30"} noteLines={0} chosen={on?.type === "custom" || undefined} end={wait(WORDS)} onPress={() => (on?.type === "custom" ? takeOff(WORDS) : onWords())} />
        <SwitchRow testID="hold-score" icon={Hand} title={HOLD} note={hold ? 'The stream says "Score being updated" until you switch this off' : "While you put a mistake right"} noteLines={0} on={hold} onToggle={() => void tell({ type: "SET_HOLD", hold: hold ? null : "card" }, HOLD)} />
        <Row testID="clear-graphics" icon={Eraser} title={CLEAR} note="The score bar stays" end={wait(CLEAR) ?? <View />} onPress={() => void tell({ type: "PANIC_CLEAR" }, CLEAR)} />
      </List>
    </>
  );
}

/** A line of one's own, on the stream until it is taken off. `words` are kept by the page: closed, or not sent, nothing is typed twice. */
export function OwnWords({ desk: { sending, tell }, words, onWords, onShown }: { desk: Desk; words: string; onWords: (words: string) => void; onShown: () => void }) {
  const { there } = useSending();
  const show = () => void tell(showNotice("custom", words), WORDS).then((shown) => shown && there.current && onShown());
  return (
    <>
      <Field testID="stream-words" label="What it says" placeholder="Play resumes at 3:30" value={words} onChangeText={onWords} maxLength={120} returnKeyType="done" />
      <Button testID="show-words" wide label="Show it on the stream" busy={sending === WORDS} disabled={!words.trim()} onPress={show} />
    </>
  );
}

/** Text that runs along the bottom of the picture. `text`: null as long as nothing was typed here, which is what the stream has. */
export function RunningText({ desk: { now, sending, tell }, text, onText }: { desk: Desk; text: string | null; onText: (text: string | null) => void }) {
  const runs = runningText(now);
  const typed = text ?? now?.scene.tickerText ?? "";
  const same = typed.trim() === runs;
  return (
    <>
      <Field testID="running-text" label="Text that runs along the bottom" placeholder="Next match: Sunday, 9:30" value={typed} onChangeText={onText} maxLength={200} returnKeyType="done" />
      <View style={{ gap: 8 }}>
        <Button testID="run-text" wide label={runs && !same ? "Change it on the stream" : "Run it on the stream"} busy={sending === RUNNING} disabled={!typed.trim() || same} onPress={() => void tell(runText(typed), RUNNING).then((got) => got && onText(null))} />
        {runs ? <Button testID="stop-text" wide look="outline" label="Take it off" busy={sending === STOP} onPress={() => void tell(stopText, STOP)} /> : null}
      </View>
    </>
  );
}
const STOP = "Take the text off";
