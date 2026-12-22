import { Column, Row, Spacer, Text } from "@expo/ui/jetpack-compose";
import { fillMaxWidth, weight } from "@expo/ui/jetpack-compose/modifiers";
import * as Notifications from "expo-notifications";
import { createCustomNotification } from "expo-widgets";
import type { LiveScore } from "./score";

/** The score as a quiet notification that stays, on the lock screen too. */
const Notice = createCustomNotification<LiveScore>("LiveScore", (p, env) => {
  "widget";
  // Runs apart from the app: nothing from outside this function is there.
  const dark = env.colorScheme === "dark";
  const ink = dark ? "#EEEFF7" : "#12142C";
  const quiet = dark ? "#A6A8BD" : "#5A5D72";
  const accent = dark ? "#C2C3FF" : "#232266";
  const top = (
    <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
      <Text color={ink} maxLines={1} style={{ fontSize: 22, fontWeight: "800" }}>{p.score}</Text>
      <Text color={quiet} maxLines={1} style={{ fontSize: 14 }}>{`  ${p.overs}`}</Text>
      <Spacer modifiers={[weight(1)]} />
      <Text color={accent} maxLines={1} style={{ fontSize: 14, fontWeight: "600" }}>{p.code}</Text>
    </Row>
  );
  return {
    collapsed: (
      <Column modifiers={[fillMaxWidth()]}>
        {top}
        <Text color={quiet} maxLines={1} style={{ fontSize: 13 }}>{p.line || p.batters}</Text>
      </Column>
    ),
    expanded: (
      <Column modifiers={[fillMaxWidth()]}>
        <Text color={quiet} maxLines={1} style={{ fontSize: 13 }}>{p.team}</Text>
        {top}
        <Text color={accent} maxLines={1} style={{ fontSize: 14, fontWeight: "600" }}>{p.line}</Text>
        <Text color={ink} maxLines={1} style={{ fontSize: 14 }}>{p.batters}</Text>
        <Text color={quiet} maxLines={1} style={{ fontSize: 13 }}>{p.bowler ? `${p.bowler}   ${p.balls}` : p.balls}</Text>
      </Column>
    ),
  };
});

const ID = "live-score";
const CHANNEL = "live-score";
/** A phone that died mid-match does not show its score for ever. */
const GONE_AFTER_MS = 3 * 60 * 60 * 1000;

let ready: Promise<unknown> | null = null;
/** Named in the phone's own settings, and never a sound. */
const channel = () =>
  (ready ??= Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "Score of the match you score",
    importance: Notifications.AndroidImportance.LOW,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    showBadge: false,
  }));

export const mayShow = async () => (await Notifications.getPermissionsAsync()).granted;

/** False when the phone will not ask (again): its settings have to be opened. */
export async function askToShow(): Promise<boolean> {
  await channel(); // Android asks only for an app that has a channel.
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function show(score: LiveScore, url: string): Promise<void> {
  await channel();
  await Notice.post(score, {
    id: ID,
    channelId: CHANNEL,
    ongoing: true,
    timeoutAfter: GONE_AFTER_MS,
    title: `${score.code} ${score.score} (${score.overs})`,
    text: score.line || score.match,
    url,
  });
}

export const clear = (): Promise<void> => Notice.cancelAll();
