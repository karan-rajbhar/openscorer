import { useLocalSearchParams } from "expo-router";
import { CircleAlert, Laptop, QrCode, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { SITE_URL } from "@/bridge/env";
import { useLinkCode } from "@/data/streams";
import { Invited } from "@/invite/invited";
import { isLive } from "@/matches/match-words";
import { ALONE, ByItself } from "@/streams/by-itself";
import { GiveLink } from "@/streams/give-link";
import { ByTool, Code, HowTo, Trouble } from "@/streams/how-to";
import { Colours, Looks } from "@/streams/look";
import { MatchGrounds } from "@/streams/match-grounds";
import { MatchSponsorsSheet, SPONSORS } from "@/streams/match-sponsors";
import { MoreOf, MoreRow } from "@/streams/more";
import { leftOn } from "@/streams/on-air";
import { OnStream, OnStreamBone, OwnWords, WORDS } from "@/streams/on-stream";
import { ByHandRow, SettingsBones, StreamSettings } from "@/streams/settings";
import { STREAMERS, Streamers } from "@/streams/streamers";
import { useDesk } from "@/streams/use-desk";
import { useRuns } from "@/streams/use-runs";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import { NOT_LET_IN } from "~/lib/invited";
import type { Match } from "~/lib/match-types";
import { overlayPath } from "~/lib/overlay/channel-link";
import { BY_ITSELF, COLOURS_SAY } from "~/lib/overlay/choices";

/** Streaming a match: the link that lays its score over a video, how to add it, and for who may what else the stream shows. */
export default function StreamPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // No ball changes what is here, and it lies under the remote for a whole match: not read again after each.
  return <Detail<Match> query={useMatchDetailQuery(id, { refetchOnChange: false })} what="match" icon={CircleAlert}>{(match) => <Stream match={match} />}</Detail>;
}

const SHEETS = {
  code: { title: "Scan this code", note: "With the camera of the phone that films" },
  phone: { title: "On a phone", note: "With PRISM Live Studio, for Android and iPhone" },
  laptop: { title: "On a laptop", note: "With OBS Studio or vMix" },
  trouble: { title: "If you do not see it", note: null },
  look: { title: "How it looks", note: "The stream changes as soon as you choose" },
  colours: { title: "Colours", note: COLOURS_SAY },
  sponsors: { title: SPONSORS, note: null },
  alone: { title: ALONE, note: BY_ITSELF },
  words: { title: WORDS, note: "They stay on the stream until you take them off" },
  ground: { title: "The ground's link", note: "Set up once in the streaming app. Then each match is put on it here." },
  people: STREAMERS,
  more: { title: "More", note: null },
};

function Stream({ match }: { match: Match }) {
  const { user, loading } = useAuth();
  const link = `${SITE_URL}${overlayPath(match.id)}`;
  const code = useLinkCode(link);
  const { scores, may, asked, state } = useRuns(match.id);
  const desk = useDesk(match.id);
  const [view, setView] = useState<keyof typeof SHEETS>("phone");
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const show = (next: typeof view) => { setView(next); setOpen(true); };
  const close = () => setOpen(false);
  const live = isLive(match) || leftOn(desk.now);
  return (
    <>
      <T v="label" c="muted">{`${match.team1.name} v ${match.team2.name}`}</T>
      <Invited to="stream" needed={!user || asked.data === false} />
      {state === "loading" ? isLive(match) && <OnStreamBone /> : may && live ? <OnStream desk={desk} onWords={() => show("words")}><ByHandRow matchId={match.id} /></OnStream> : null}
      <SectionTitle title="The score for your video" />
      <T c="muted">{`Paste this link into your streaming app. The score lies on top of the video and changes after every ball.${match.status === "scheduled" ? " Until the start it shows the teams and the time." : ""}`}</T>
      <GiveLink link={link} />
      <Button testID="show-code" wide look="soft" icon={QrCode} label="Show a code to scan" onPress={() => show("code")} />
      <SectionTitle title="How to add it" />
      <List>
        <Row testID="how-phone" icon={Smartphone} title={SHEETS.phone.title} note="With PRISM Live Studio" onPress={() => show("phone")} />
        <Row testID="how-laptop" icon={Laptop} title={SHEETS.laptop.title} note={SHEETS.laptop.note} onPress={() => show("laptop")} />
      </List>
      {state === "loading" ? <SettingsBones />
        : may ? <StreamSettings match={match} desk={desk} scores={scores} live={live} onOpen={show} />
        : (
          <>
            {state === "failed" ? <CouldNotLoad what="the rest of this page" error={asked.error} onRetry={() => void asked.refetch()} />
              : <T c="muted">{`How it looks is chosen here too, by who scores the match or runs its graphics.${user ? ` ${NOT_LET_IN}` : ""}`}</T>}
            <List><MoreRow onOpen={() => show("more")} /></List>
          </>
        )}
      {!user && !loading ? <Button wide look="outline" label="Sign in" onPress={() => go("/sign-in")} /> : null}
      <Sheet open={open} onClose={close} {...SHEETS[view]} tall={view === "people" || view === "alone"} footer={view === "phone" || view === "laptop" ? <GiveLink link={link} /> : undefined}>
        {view === "code" ? (code.data ? <><Code rows={code.data} /><T>Open the link there. Then copy its address, and paste it into the streaming app.</T></> : code.isError ? <CouldNotLoad what="the code" error={code.error} onRetry={() => void code.refetch()} /> : <Bone height={280} />)
          : view === "phone" ? <HowTo tool="prism" />
          : view === "laptop" ? <ByTool tools={["obs", "vmix"]} of={HowTo} />
          : view === "trouble" ? <ByTool tools={["prism", "obs", "vmix"]} of={Trouble} />
          : view === "look" ? <Looks desk={desk} />
          : view === "colours" ? <Colours match={match} desk={desk} />
          : view === "sponsors" ? <MatchSponsorsSheet match={match} desk={desk} />
          : view === "alone" ? <ByItself desk={desk} />
          : view === "more" ? <MoreOf link={link} desk={desk} may={may} />
          : view === "words" ? <OwnWords desk={desk} words={words} onWords={setWords} onShown={close} />
          : view === "people" ? <Streamers matchId={match.id} />
          : <MatchGrounds matchId={match.id} />}
      </Sheet>
    </>
  );
}
