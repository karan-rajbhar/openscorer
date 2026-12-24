import { Stack, usePreventRemove } from "expo-router";
import { CircleAlert, CircleCheck, Ellipsis } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { View } from "react-native";
import { play, playNext } from "@/bridge/haptics";
import { Button, IconButton } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { SLOW_SEND_MS, useAutoClose } from "~/components/auction/use-auction";
import { AIM_NEW_PLAYER_MS } from "~/lib/auction/aim";
import type { PoolPlayer } from "~/lib/auction/types";
import { useReadOut } from "./bar-parts";
import { Between } from "./between";
import { useTimeUp } from "./clock";
import { ToTournament } from "./entry";
import { partPath } from "./links";
import { Pad } from "./pad";
import { PlayerSheet } from "./player-sheet";
import { ResultFiles } from "./result-files";
import { RunSheet, type RunView } from "./run-sheet";
import { messageOf, onTop, startOf } from "./run-words";
import { PartRows } from "./setup/part-rows";
import { Squads } from "./squads";
import { useTaps } from "./taps";
import type { LiveAuction } from "./use-live-auction";
import { countsOf } from "./words";

/** The auctioneer's page: before the start, a player up, between two, the end. */
export function Run({ now }: { now: LiveAuction }) {
  const { auction, live, sum, status, line } = now;
  const taps = useTaps(now);
  const timeUp = useTimeUp(now);
  const weak = useWaited(taps.taps[0]?.at);
  const [height, setHeight] = useState(0);
  const [down, setDown] = useState(0);
  const [sheet, setSheet] = useState<{ open: boolean; view: RunView }>({ open: false, view: "menu" });
  const [asked, setAsked] = useState<{ player: PoolPlayer | null; at: string } | null>(null);
  const [starts, setStarts] = useState(false);
  /** The group to draw from, kept from one player to the next; and the order it was chosen under, as in another it means nothing. */
  const [from, setFrom] = useState<{ id: string; order: string } | null>(null);
  const { order } = auction.rules;

  const begun = live !== null && (status === "live" || status === "paused");
  // Paused it has other keys in the same places.
  const page = !begun ? (status === "finished" ? "end" : "start") : `${status} ${taps.lot ? taps.lot.seq : "between"}`;
  // A sheet goes with the page it was opened on: that one may come back, after an Undo or a pause.
  if (asked && asked.at !== page) setAsked(null);
  if (starts && page !== "start") setStarts(false);
  const message = begun ? messageOf(auction, { live, line, notice: now.notice, taps, weak, timeUp }) : null;
  useReadOut(message && message.text);

  // Where the clock sells: at once, but never over a bid that is on its way.
  useAutoClose(auction, live, timeUp ? 0 : null, now.send, taps.taps.length === 0 && line !== "none");
  useEffect(() => {
    if (taps.cue) playNext(taps.cue.feel);
  }, [taps.cue]);
  // The first tap has gone out. What waits behind it would be lost and nobody told, so the way back waits too.
  usePreventRemove(taps.taps.length > 1 && line !== "none", () => play("refused"));

  const title = begun ? onTop(sum, line) : "Player auction";
  // Not made anew with every bid: the app draws all its pages' bars for it.
  const bar = useMemo(() => ({ title, headerRight: () => <IconButton icon={Ellipsis} label="More" onPress={() => setSheet({ open: true, view: "menu" })} /> }), [title]);
  const show = (player: PoolPlayer | null) => setAsked({ player, at: page });
  const open = (view: RunView) => setSheet({ open: true, view });
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <Stack.Screen options={bar} />
      <Rest key={page}>
        {!begun ? (status === "finished" ? <End now={now} onPlayer={show} onSquads={() => open("squads")} /> : <Start now={now} onStart={() => setStarts(true)} />)
          : !taps.lot ? <Between now={now} live={live} taps={taps} message={message} from={from?.order === order ? from.id : null} onFrom={(id) => setFrom({ id, order })} onFinish={() => open("finish")} />
          // The keys are as high as there is room for.
          : height ? <Pad now={now} live={live} lot={taps.lot} taps={taps} message={message} height={height} down={down} onDown={setDown} onPlayer={show} /> : null}
      </Rest>
      {/* Not in the pages: a sheet goes down by itself when the page under it changes. */}
      <PlayerSheet player={asked && asked.player} rules={auction.rules} open={asked !== null} onClose={() => setAsked(null)} />
      <StartSheet now={now} open={starts} onClose={() => setStarts(false)} />
      <RunSheet now={now} open={sheet.open} view={sheet.view} onView={open} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </View>
  );
}

/** Whether what began at `since` has taken so long that somebody wonders. */
function useWaited(since: number | undefined): boolean {
  const follow = useCallback((changed: () => void) => {
    const timer = since === undefined ? undefined : setTimeout(changed, Math.max(0, since + SLOW_SEND_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [since]);
  return useSyncExternalStore(follow, () => since !== undefined && Date.now() - since >= SLOW_SEND_MS);
}

/** For a moment a new page takes no tap: a second one on Sold, or on "Go on", was not meant to draw anybody. */
function Rest({ children }: { children: ReactNode }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), AIM_NEW_PLAYER_MS);
    return () => clearTimeout(timer);
  }, []);
  return <View pointerEvents={over ? "auto" : "none"} style={{ flex: 1 }}>{children}</View>;
}

function Start({ now, onStart }: { now: LiveAuction; onStart: () => void }) {
  const colors = useColors();
  const { steps, ready } = startOf(now.auction, now.pool);
  return (
    <Screen>
      <SectionTitle title="Get it ready" />
      <List>
        {steps.map(({ key, label, detail, done, short }) => {
          const fine = done && !short;
          const Mark = fine ? CircleCheck : CircleAlert;
          return <Row key={key} testID={`step-${key}`} title={label} note={detail} lead={<Mark size={22} color={fine ? colors.brand : colors.warning} />} onPress={() => go(partPath(now.id, key))} />;
        })}
      </List>
      <Button testID="start" wide label="Start the auction" disabled={!ready} onPress={onStart} />
      <SectionTitle title="If you like" />
      <PartRows now={now} parts={["categories", "registration"]} />
      <ToTournament now={now} />
    </Screen>
  );
}

/** It takes some seconds: everybody's figures are read again. */
function StartSheet({ now: { busy, notice, send }, open, onClose }: { now: LiveAuction; open: boolean; onClose: () => void }) {
  const starting = busy === "start";
  return (
    <Sheet open={open} onClose={onClose} title="Start the auction?" note="The teams are fixed from then on.">
      {notice ? <T v="small" c={notice.tone === "error" ? "danger" : "muted"} accessibilityLiveRegion="polite">{notice.text}</T> : null}
      <Button testID="do-start" wide label={starting ? "Starting" : "Start it"} busy={starting} disabled={busy !== null} onPress={() => void send({ type: "start" })} />
      <Button wide look="ghost" label="Not yet" onPress={onClose} />
    </Sheet>
  );
}

function End({ now, onPlayer, onSquads }: { now: LiveAuction; onPlayer: (player: PoolPlayer | null) => void; onSquads: () => void }) {
  return (
    <Screen>
      <View>
        <T v="heading">The auction is over</T>
        <T c="muted" figures>{countsOf(now.sum, "finished")}</T>
      </View>
      <View style={{ gap: 8 }}>
        <Button testID="squads" wide label="Put the squads into the teams" onPress={onSquads} />
        <T v="small" c="muted" center>{now.auction.squads_synced_at ? "They are in. Do it again after a change" : "Then matches and scoring use them"}</T>
      </View>
      <ResultFiles now={now} />
      <Squads sum={now.sum} rules={now.auction.rules} status="finished" onPlayer={(p) => onPlayer(p.player)} />
      <ToTournament now={now} />
    </Screen>
  );
}
