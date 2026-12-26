import { Handshake, Pointer, Send, Sparkles, UserPen, Video } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { useGroundLinks } from "@/data/streams";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { OVERLAY_THEMES } from "~/components/overlay/overlay-themes";
import type { Match } from "~/lib/match-types";
import { byThemselves, COLOUR_PAIRS, coloursName, teamPairs, THEY_COME } from "~/lib/overlay/choices";
import { TEST_SAYS, testLine } from "~/lib/overlay/desk";
import { sceneOf } from "~/lib/overlay-state";
import { ALONE } from "./by-itself";
import { groundsOf } from "./links";
import { Dots, LookPicture, Places } from "./look";
import { SPONSORS, useOnStream } from "./match-sponsors";
import { MoreRow } from "./more";
import { lookOf } from "./on-air";
import { STREAMERS } from "./streamers";
import { TEST, type Desk } from "./use-desk";

const WHERE = "Where the score bar sits";

/** As high as what comes in its place. */
export const SettingsBones = () => <><Bone height={140} /><Bone height={100} /><Bone height={60} /></>;

export const ByHandRow = ({ matchId }: { matchId: string }) => <Row testID="stream-graphics" icon={Pointer} title="Graphics by hand" note="Scorecards, a batter, a four: for somebody who does not score" noteLines={0} onPress={() => go(`/matches/${matchId}/graphics`)} />;

type Opens = "look" | "colours" | "sponsors" | "alone" | "ground" | "people" | "trouble" | "more";

/** What a match's stream looks like, a test of it, and who and what else belongs to it: for who may run its graphics. `live`: what is on it now stands above, with the way to the remote. */
export function StreamSettings({ match, desk, scores, live = false, onOpen }: { match: Match; desk: Desk; scores: boolean; live?: boolean; onOpen: (what: Opens) => void }) {
  const { now, loaded, down, choose } = desk;
  const { note: sponsors } = useOnStream(match.id, desk);
  const grounds = useGroundLinks("match", match.id).data;
  if (!loaded) return down ? <T c="muted" center>No signal. How the stream looks can be changed once it is back.</T> : <SettingsBones />;
  const look = OVERLAY_THEMES.find((t) => t.id === lookOf(now))!;
  const { colours, layout } = sceneOf({}, now?.scene);
  return (
    <>
      <SectionTitle title="How it looks" />
      <List>
        <Row testID="stream-look" lead={<LookPicture look={look.id} width={80} />} title={look.label} onPress={() => onOpen("look")} />
        <Row testID="stream-colours" lead={<Dots colours={colours} />} title="Colours" note={coloursName(colours, [...teamPairs([match.team1, match.team2]), ...COLOUR_PAIRS])} onPress={() => onOpen("colours")} />
      </List>
      <T v="label" c="muted">{WHERE}</T>
      <Places label={WHERE} value={layout} onPick={(place) => choose({ type: "SET_LAYOUT", layout: place }, WHERE)} />
      <List><Row testID="stream-sponsors" icon={Handshake} title={SPONSORS} note={sponsors} noteLines={0} onPress={() => onOpen("sponsors")} /></List>
      <Test desk={desk} onTrouble={() => onOpen("trouble")} />
      <SectionTitle title="During the match" />
      <List>
        <Row testID="stream-alone" icon={Sparkles} title={ALONE} note={THEY_COME[byThemselves(now)]} noteLines={0} onPress={() => onOpen("alone")} />
        {live ? null : <ByHandRow matchId={match.id} />}
        {scores ? <Row testID="stream-people" icon={UserPen} title={STREAMERS.title} note="Somebody else, who does not score" noteLines={0} onPress={() => onOpen("people")} /> : null}
      </List>
      <List>
        <Row testID="stream-ground" icon={Video} title="The ground's link" note={(grounds && grounds !== "refused" && groundsOf(grounds.links, match.id)) || "Set up once, then every match there shows on it"} noteLines={0} onPress={() => onOpen("ground")} />
        <MoreRow onOpen={() => onOpen("more")} />
      </List>
    </>
  );
}

/** A line on the stream for a minute, and whether it got there: only who looks at the stream can say. */
function Test({ desk: { now, last, goes, choose }, onTrouble }: { desk: Desk; onTrouble: () => void }) {
  const [seen, setSeen] = useState<string | null>(null);
  const test = last?.label === TEST && last.id !== seen ? last : null;
  const seeIt = () => {
    if (!test) return;
    setSeen(test.id);
    // Unless something else is there by now.
    if (now?.strap?.id === test.command.strap?.id) choose({ type: "HIDE_STRAP" }, "Take the test off");
    toast.success("Your stream shows the score");
  };
  return (
    <>
      <SectionTitle title="Does it work?" />
      <Button testID="send-test" wide look="soft" icon={Send} label={TEST} busy={goes(TEST)} onPress={() => choose(testLine(), TEST)} />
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
