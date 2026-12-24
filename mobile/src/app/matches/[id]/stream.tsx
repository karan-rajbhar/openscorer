import { useLocalSearchParams } from "expo-router";
import { CircleAlert, Laptop, QrCode, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { SITE_URL } from "@/bridge/env";
import { useLinkCode } from "@/data/streams";
import { Invited } from "@/invite/invited";
import { isLive } from "@/matches/match-words";
import { GiveLink } from "@/streams/give-link";
import { ByTool, Code, HowTo, Trouble } from "@/streams/how-to";
import { MatchGrounds } from "@/streams/match-grounds";
import { leftOn } from "@/streams/on-air";
import { OnStream, OnStreamBone, OwnWords, WORDS } from "@/streams/on-stream";
import { Looks, StreamSettings } from "@/streams/settings";
import { STREAMERS, Streamers } from "@/streams/streamers";
import { useDesk } from "@/streams/use-desk";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { useCanProduceOverlayQuery, useMatchAdminQuery, useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";
import { overlayPath } from "~/lib/overlay/channel-link";

/** Streaming a match: the link that lays its score over a video, how to add it, and for who may what else the stream shows. */
export default function StreamPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Detail<Match> query={useMatchDetailQuery(id)} what="match" icon={CircleAlert}>{(match) => <Stream match={match} />}</Detail>;
}

const SHEETS = {
  code: { title: "Scan this code", note: "With the camera of the phone that films" },
  phone: { title: "On a phone", note: "With PRISM Live Studio, for Android and iPhone" },
  laptop: { title: "On a laptop", note: "With OBS Studio or vMix" },
  trouble: { title: "If you do not see it", note: null },
  look: { title: "How it looks", note: "The picture changes as soon as you choose" },
  words: { title: WORDS, note: "They stay on the stream until you take them off" },
  ground: { title: "The ground's link", note: "Set up once in the streaming app. Then each match is put on it here." },
  people: STREAMERS,
};

function Stream({ match }: { match: Match }) {
  const { user, loading } = useAuth();
  const link = `${SITE_URL}${overlayPath(match.id)}`;
  const code = useLinkCode(link);
  const scorer = useMatchAdminQuery(match.id, user?.id);
  const streamer = useCanProduceOverlayQuery(match.id, user?.id, scorer.data === false);
  const asked = scorer.data === false ? streamer : scorer;
  const may = asked.data === true;
  const state = user ? loadState(asked) : loading ? "loading" : "ready";
  const desk = useDesk(match.id);
  const [view, setView] = useState<keyof typeof SHEETS>("phone");
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const show = (next: typeof view) => { setView(next); setOpen(true); };
  const close = () => setOpen(false);
  return (
    <>
      <T v="label" c="muted">{`${match.team1.name} v ${match.team2.name}`}</T>
      <Invited to="stream" needed={!user || asked.data === false} />
      {state === "loading" ? isLive(match) && <OnStreamBone /> : may && (isLive(match) || leftOn(desk.now)) ? <OnStream desk={desk} onWords={() => show("words")} /> : null}
      <SectionTitle title="The score for your video" />
      <T c="muted">{`Paste this link into your streaming app. The score lies on top of the video and changes after every ball.${match.status === "scheduled" ? " Until the start it shows the teams and the time." : ""}`}</T>
      <GiveLink link={link} />
      <Button testID="show-code" wide look="soft" icon={QrCode} label="Show a code to scan" onPress={() => show("code")} />
      <SectionTitle title="How to add it" />
      <List>
        <Row testID="how-phone" icon={Smartphone} title={SHEETS.phone.title} note="With PRISM Live Studio" onPress={() => show("phone")} />
        <Row testID="how-laptop" icon={Laptop} title={SHEETS.laptop.title} note={SHEETS.laptop.note} onPress={() => show("laptop")} />
      </List>
      {state === "loading" ? <><Bone height={76} /><Bone height={52} /><Bone height={150} /></>
        : state === "failed" ? <CouldNotLoad what="the rest of this page" error={asked.error} onRetry={() => void asked.refetch()} />
        : may ? <StreamSettings matchId={match.id} desk={desk} scores={scorer.data === true} onOpen={show} />
        : <T c="muted">How it looks is chosen here too, by who scores the match or runs its graphics.</T>}
      {!user && !loading ? <Button wide look="outline" label="Sign in" onPress={() => go("/sign-in")} /> : null}
      <Sheet open={open} onClose={close} {...SHEETS[view]} tall={view === "people"} footer={view === "phone" || view === "laptop" ? <GiveLink link={link} /> : undefined}>
        {view === "code" ? (code.data ? <><Code rows={code.data} /><T>Open the link there. Then copy its address, and paste it into the streaming app.</T></> : code.isError ? <CouldNotLoad what="the code" error={code.error} onRetry={() => void code.refetch()} /> : <Bone height={280} />)
          : view === "phone" ? <HowTo tool="prism" />
          : view === "laptop" ? <ByTool tools={["obs", "vmix"]} of={HowTo} />
          : view === "trouble" ? <ByTool tools={["prism", "obs", "vmix"]} of={Trouble} />
          : view === "look" ? <Looks desk={desk} />
          : view === "words" ? <OwnWords desk={desk} words={words} onWords={setWords} onShown={close} />
          : view === "people" ? <Streamers matchId={match.id} />
          : <MatchGrounds matchId={match.id} />}
      </Sheet>
    </>
  );
}
