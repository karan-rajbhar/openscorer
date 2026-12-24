import { ArrowUpRight, Image as ImageIcon, Link2, Radio, Share2, Table2 } from "lucide-react-native";
import { useRef, useState, type ComponentRef } from "react";
import { useWindowDimensions, View } from "react-native";
import { useFileWaits } from "@/data/unsent";
import { BlockView } from "@/blocks/block-view";
import { matchReport } from "@/files/app-files";
import { FileList } from "@/files/file-list";
import { FollowRow } from "@/follow/follow-button";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Sheet } from "@/ui/sheet";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { blockTitle } from "~/lib/blocks/words";
import { useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";
import { matchShareMessage } from "~/lib/share-match";
import { AwardPicture } from "./award";
import { awardMessage, awardOf, type Award } from "./award-words";
import { menuOf, type MenuItem } from "./match-menu";
import { closeMatchSheet, isStep, leaveMatchSheet, openShare, useMatchSheet } from "./match-sheet-store";
import { stepName } from "./more";
import { More, StepView } from "./more-sheet";
import { isWhole } from "./picture-data";
import { PICTURE_WIDTH, ScorePicture } from "./score-picture";
import { shareMatch, sharePicture } from "./share";

/** What a held match offers, what is behind "⋯" on its page, and its picture to send: one sheet, for all the cards of all the pages. */
export function MatchSheet() {
  const { open, match, view, whom } = useMatchSheet();
  if (!match) return null;
  const teams = `${match.team1.name} v ${match.team2.name}`;
  if (isStep(view)) {
    return <Sheet open={open} onClose={leaveMatchSheet} title={`${stepName(view, match)}${view === "delete" ? "?" : ""}`} note={teams}><StepView step={view} match={match} /></Sheet>;
  }
  if (view === "block" && whom) return <Sheet open={open} onClose={closeMatchSheet} title={blockTitle(whom)}><BlockView whom={whom} onClose={closeMatchSheet} /></Sheet>;
  return (
    <Sheet open={open} onClose={closeMatchSheet} title={view === "award" ? "Player of the match" : view === "picture" ? "Share the match" : teams}>
      {view === "menu" ? <Menu match={match} /> : view === "more" ? <More match={match} /> : <Picture key={`${match.id}${view}`} listed={match} award={view === "award" ? awardOf(match) : null} />}
    </Sheet>
  );
}

const ICON = { open: ArrowUpRight, scorecard: Table2, score: Radio, share: Share2 };

function Menu({ match }: { match: Match }) {
  const { user } = useAuth();
  const choose = ({ path }: MenuItem) => {
    if (!path) return openShare(match);
    closeMatchSheet();
    go(path);
  };
  return (
    <>
      <List>
        {menuOf(match, user?.id).map((item) => <Row key={item.key} testID={`match-${item.key}`} icon={ICON[item.key]} title={item.title} onPress={() => choose(item)} />)}
      </List>
      <FollowRow match={match} />
    </>
  );
}

/** The score, or the `award` of the match, as it will be sent. */
function Picture({ listed, award }: { listed: Match; award: Award | null }) {
  const colors = useColors();
  const { width, height } = useWindowDimensions();
  const picture = useRef<ComponentRef<typeof View>>(null);
  const [tall, setTall] = useState(0);
  const [busy, setBusy] = useState(false);
  const found = useMatchDetailQuery(isWhole(listed) ? null : listed.id, { liveScorecard: true });
  const match = isWhole(listed) ? listed : found.data;
  const said = award ? awardMessage(award) : undefined;
  const failed = !match && loadState(found) !== "loading";
  // A list's match has its scores: the rows do not wait for the picture.
  const report = award ? null : matchReport(match ?? listed);
  const waits = useFileWaits(listed.id);
  // All of it in sight, with what is below: the rows of a report take more.
  const most = report ? Math.max(140, height - 480) : height * 0.55;
  const scale = Math.min(1, (Math.min(width, 640) - 32) / PICTURE_WIDTH, tall ? most / tall : 1);
  // Closed only when it is sent: an iPhone's share sheet stands on this one.
  const send = (work: Promise<void>) => {
    setBusy(true);
    void work.catch(() => undefined).then(() => {
      setBusy(false);
      closeMatchSheet();
    });
  };
  return (
    <>
      {match ? (
        <View accessible accessibilityRole="image" accessibilityLabel={said ?? matchShareMessage(match)} style={{ alignSelf: "center", width: PICTURE_WIDTH * scale + 2, height: tall * scale + 2, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
          <View style={{ position: "absolute", top: 0, left: 0, width: PICTURE_WIDTH, transformOrigin: "top left", transform: [{ scale }] }}>
            {award ? <AwardPicture ref={picture} match={match} award={award} onLayout={(e) => setTall(e.nativeEvent.layout.height)} />
              : <ScorePicture ref={picture} match={match} onLayout={(e) => setTall(e.nativeEvent.layout.height)} />}
          </View>
        </View>
      ) : failed ? (
        <T c="muted" center>The picture could not be made. You can still share the link.</T>
      ) : <Bone height={most * 0.8} round={radius.md} />}
      {failed ? null : <Button testID="share-picture" wide icon={ImageIcon} label="Share the picture" busy={busy} disabled={!match} onPress={() => match && send(sharePicture(picture, match, said))} />}
      {/* The site makes it: a chase that ended without a signal would still be going on in it. */}
      <FileList file={report} busy={busy} waits={waits} onDone={closeMatchSheet}>
        <Row testID="share-link" icon={Link2} title="Share the link" end={<View />} disabled={busy} onPress={() => send(shareMatch(match ?? listed, said))} />
      </FileList>
    </>
  );
}
