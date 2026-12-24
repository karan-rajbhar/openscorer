import { Handshake, Palette, Pointer, Send, Sparkles, UserPen, Video } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { useGroundLinks, useMatchSponsors } from "@/data/streams";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Bone } from "@/ui/states";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { OVERLAY_THEMES } from "~/components/overlay/overlay-themes";
import { LAYOUTS } from "~/lib/overlay/desk";
import { groundsOf } from "./links";
import { byThemselves, looksFor, lookOf, sponsorsRow, switchThem, TEST_SAYS, testLine } from "./on-air";
import { STREAMERS } from "./streamers";
import { TEST, type Desk } from "./use-desk";

const ALONE = { all: "Fours, sixes, wickets and more, as they happen", some: "Only some of them are on", none: "Only the score, until somebody shows one" };
const SPONSORS = "Sponsors";
const WHERE = "Where the score bar sits";
const PLACES = LAYOUTS.map(({ id, label }) => ({ value: id, label }));

type Opens = "look" | "ground" | "people" | "trouble";

/** What a match's stream looks like, a test of it, and who and what else belongs to it: for who may run its graphics. */
export function StreamSettings({ matchId, desk, scores, onOpen }: { matchId: string; desk: Desk; scores: boolean; onOpen: (what: Opens) => void }) {
  const colors = useColors();
  const { now, loaded, down, sending, tell } = desk;
  const theirs = useMatchSponsors(matchId).data?.sponsors;
  const grounds = useGroundLinks("match", matchId).data;
  if (!loaded) return down ? <T c="muted" center>No signal. How the stream looks can be changed once it is back.</T> : <><Bone height={76} /><Bone height={52} /><Bone height={150} /></>;
  const look = OVERLAY_THEMES.find((t) => t.id === lookOf(now))!;
  const alone = byThemselves(now);
  const sponsors = theirs && sponsorsRow(now?.scene.sponsors ?? [], theirs);
  const put = sponsors?.put;
  return (
    <>
      <SectionTitle title="How it looks" />
      <List><Row testID="stream-look" icon={Palette} title={look.label} note={look.description} noteLines={0} onPress={() => onOpen("look")} /></List>
      <T v="label" c="muted">{WHERE}</T>
      <Segmented label={WHERE} items={PLACES} value={now?.scene.layout ?? "bottom"} onChange={(layout) => void tell({ type: "SET_LAYOUT", layout }, WHERE)} />
      <List>
        <SwitchRow testID="graphics-alone" icon={Sparkles} title="Graphics by themselves" note={ALONE[alone]} noteLines={0} on={alone !== "none"} onToggle={() => void tell(switchThem(now, alone === "none"), "Graphics by themselves")} />
        <Row testID="stream-graphics" icon={Pointer} title="Graphics by hand" note="For somebody who does not score" onPress={() => go(`/matches/${matchId}/graphics`)} />
        {sponsors ? <Row testID="stream-sponsors" icon={Handshake} title={SPONSORS} note={sponsors.note} noteLines={0} end={sending === SPONSORS ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={put ? () => void tell({ type: "SET_SPONSORS", sponsors: put }, SPONSORS) : undefined} /> : null}
      </List>
      <Test desk={desk} onTrouble={() => onOpen("trouble")} />
      <List>
        <Row testID="stream-ground" icon={Video} title="The ground's link" note={(grounds && grounds !== "refused" && groundsOf(grounds.links, matchId)) || "Set up once, then every match there shows on it"} noteLines={0} onPress={() => onOpen("ground")} />
        {scores ? <Row testID="stream-people" icon={UserPen} title={STREAMERS.title} note="Somebody else, who does not score" onPress={() => onOpen("people")} /> : null}
      </List>
    </>
  );
}

/** A line on the stream for a minute, and whether it got there: only who looks at the stream can say. */
function Test({ desk: { now, last, sending, tell }, onTrouble }: { desk: Desk; onTrouble: () => void }) {
  const [seen, setSeen] = useState<string | null>(null);
  const test = last?.label === TEST && last.id !== seen ? last : null;
  const seeIt = () => {
    if (!test) return;
    setSeen(test.id);
    // Unless something else is there by now.
    if (now?.strap?.id === test.command.strap?.id) void tell({ type: "HIDE_STRAP" }, "Take the test off");
    toast.success("Your stream shows the score");
  };
  return (
    <>
      <SectionTitle title="Does it work?" />
      <Button testID="send-test" wide look="soft" icon={Send} label={TEST} busy={sending === TEST} onPress={() => void tell(testLine(), TEST)} />
      <View accessibilityLiveRegion="polite" style={{ gap: 10 }}>
        {test?.status === "failed" ? <T c="danger">{`Not sent. ${test.message ?? "Try again."}`}</T>
          : test && test.status !== "sending" ? (
            <>
              <T>{`Sent. Look for "${TEST_SAYS}" on the stream. It stays for a minute.`}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Button testID="test-seen" size="sm" look="outline" label="I see it" onPress={seeIt} />
                <Button testID="test-not-seen" size="sm" look="outline" label="I do not see it" onPress={onTrouble} />
              </View>
            </>
          ) : <T v="small" c="muted">A line on the stream for a minute, so that you know before the first ball.</T>}
      </View>
    </>
  );
}

/** The looks, each in one line. A tap changes the picture at once. */
export function Looks({ desk: { now, sending, tell } }: { desk: Desk }) {
  const colors = useColors();
  const look = lookOf(now);
  return (
    <List>
      {looksFor(look).map(({ id, label, description }) => (
        <Row key={id} testID={`look-${id}`} title={label} note={description} noteLines={0} chosen={id === look} end={sending === label ? <ActivityIndicator color={colors.brand} /> : undefined} onPress={() => id !== look && void tell({ type: "SET_THEME", theme: id }, label)} />
      ))}
    </List>
  );
}
