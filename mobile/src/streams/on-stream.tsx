import { CloudRain, CupSoda, Eraser, Hand, MessageSquareText } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { useSending } from "@/data/use-sending";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Bone } from "@/ui/states";
import { useColors } from "@/ui/theme";
import { AT_THE_GROUND, noticeOn, showNotice } from "./on-air";
import type { Desk } from "./use-desk";

export const WORDS = "Your own words";
const HOLD = "Hold the score";
const CLEAR = "Clear the graphics";
const ICON = { drinks: CupSoda, rain_delay: CloudRain };
const TAP = "On the stream now. Tap to take it off";

/** As high as what comes in its place. */
export const OnStreamBone = () => <Bone height={350} />;

/** While the match is on: the few things a scorer shows or takes off with one tap. */
export function OnStream({ desk: { now, loaded, down, sending, tell }, onWords }: { desk: Desk; onWords: () => void }) {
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
