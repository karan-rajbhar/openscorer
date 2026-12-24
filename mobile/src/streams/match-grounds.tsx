import { MonitorCheck, Video } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { useGroundLinks, type GroundLinks } from "@/data/streams";
import { Button } from "@/ui/button";
import { List, Row } from "@/ui/list";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { putMatchOnChannel } from "~/app/overlay/channel/actions";
import { channelPath, type StreamChannel } from "~/lib/overlay/channel-link";
import { GiveLink } from "./give-link";
import { NewGround, useChange } from "./ground-views";
import { inTheWay, whatIsOn } from "./links";

/** The links of grounds a match may be put on: a tap puts it there, another takes it off. */
export function MatchGrounds({ matchId }: { matchId: string }) {
  const { data, isError, error, refetch } = useGroundLinks("match", matchId);
  if (data && data !== "refused") return <Grounds matchId={matchId} {...data} />;
  return data || isError ? <CouldNotLoad what="the links" error={error} onRetry={() => void refetch()} /> : <Bone height={76} />;
}

function Grounds({ matchId, links: read, matches }: GroundLinks & { matchId: string }) {
  const colors = useColors();
  const { change, busy, what } = useChange();
  /** The one that would leave another match. */
  const [asked, setAsked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // There at once, before the list was read again: a second tap on "Add" would make a second one.
  const [made, setMade] = useState<StreamChannel | null>(null);
  const links = made && !read.some((l) => l.id === made.id) ? [...read, made] : read;
  const put = (link: StreamChannel, on: boolean) => {
    setAsked(null);
    void change(() => putMatchOnChannel(link.id, on ? matchId : null), on ? `${link.name} shows this match now` : `Nothing is on ${link.name} now`, link.id);
  };
  const here = links.filter((l) => l.match_id === matchId);
  return (
    <>
      {links.length ? (
        <List>
          {links.map((link) => {
            const other = inTheWay(link, matchId, matches);
            const on = link.match_id === matchId;
            return asked === link.id && other ? (
              <View key={link.id} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 12 }}>
                <T v="strong">{`${link.name} shows ${other} now. Show this match there?`}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Button testID="keep-ground" size="sm" look="outline" label="Leave it" onPress={() => setAsked(null)} />
                  <Button testID="switch-ground" size="sm" label="Show this one" onPress={() => put(link, true)} />
                </View>
              </View>
            ) : (
              <Row
                key={link.id}
                testID={`ground-${link.name}`}
                icon={on ? MonitorCheck : Video}
                title={link.name}
                note={on ? "Shows this match. Tap to take it off" : whatIsOn(link, matches)}
                noteLines={0}
                chosen={on}
                disabled={busy}
                end={what === link.id ? <ActivityIndicator color={colors.brand} /> : undefined}
                onPress={() => (other ? setAsked(link.id) : put(link, !on))}
              />
            );
          })}
        </List>
      ) : null}
      {here.map((link) => (
        <View key={link.id} style={{ gap: 8 }}>
          <T v="small" c="muted">{`The streaming app needs the link of ${link.name} once. After that it stays there.`}</T>
          <GiveLink link={`${SITE_URL}${channelPath(link.id)}`} />
        </View>
      ))}
      {adding || !links.length ? (
        <>
          <T c="muted">{links.length ? "Name it after the ground, or the camera." : "There is none yet. This one is yours: name it after the ground, or the camera."}</T>
          <NewGround clubId={null} first={!links.length} onMade={(link) => { setAdding(false); setMade(link); put(link, true); }} />
        </>
      ) : (
        <Button wide look="ghost" label="Add a link of your own" onPress={() => setAdding(true)} />
      )}
    </>
  );
}
