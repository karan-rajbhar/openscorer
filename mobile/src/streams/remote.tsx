import { CloudOff } from "lucide-react-native";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { NO_RIPPLE, useScale } from "@/auction/bar-parts";
import { serverAhead, watchServerClock } from "@/auction/server-clock";
import { play } from "@/bridge/haptics";
import { lineDown, watchLine } from "@/matches/line";
import { SectionTitle } from "@/ui/list";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { Screen } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors, type Colors } from "@/ui/theme";
import { useAim } from "~/components/auction/use-aim";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { useKeepConnectionWarm } from "~/lib/hooks/useKeepConnectionWarm";
import type { LiveSnapshot } from "~/lib/hooks/useLiveState";
import type { Match } from "~/lib/match-types";
import { strapEndsAt } from "~/lib/overlay-state";
import { Refused } from "./refused";
import { inWords, keysOf, onPicture } from "./remote-words";
import { useDesk } from "./use-desk";
import { useRuns } from "./use-runs";

interface RemoteOf {
  match: Match;
  live: Pick<LiveSnapshot, "state" | "loaded" | "matchRev">;
}

/**
 * What a stream shows, changed with one thumb by somebody at the ground who
 * does not score. The screen may go dark as always: in a pocket no key is to
 * be pressed.
 */
export function Remote({ match, live }: RemoteOf) {
  const { may, asked, state } = useRuns(match.id);
  const [had, setHad] = useState(false);
  if (may && !had) setHad(true);
  const { refetch } = asked;
  // Who runs the graphics is part of the match: once that has changed, with the next ball, it is asked again.
  const rev = useRef(live.matchRev);
  useEffect(() => {
    const changed = rev.current !== null && rev.current !== live.matchRev;
    rev.current = live.matchRev;
    if (changed) void refetch();
  }, [live.matchRev, refetch]);
  if (had) return <Keys match={match} live={live} gone={state === "ready" && !may} onRefused={() => void refetch()} />;
  return (
    <Screen>
      {state === "loading" ? <Bones />
        : state === "failed" ? <CouldNotLoad what="who runs the graphics" error={asked.error} onRetry={() => void refetch()} />
        : <Refused title="You do not run the graphics of this match" />}
    </Screen>
  );
}

const Bones = () => <><Bone height={190} /><Bone height={78} /><Bone height={78} /><Bone height={78} /></>;

/** The server's time, as far as anything here goes by it: it is `ends` once that is over. */
function useServerTime(ends: number | null): number {
  const ahead = useSyncExternalStore(watchServerClock, serverAhead) ?? 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (ends === null) return;
    const timer = setTimeout(() => setNow(ends - ahead), Math.max(0, ends - ahead - Date.now()));
    return () => clearTimeout(timer);
  }, [ends, ahead]);
  return now + ahead;
}

/** `gone`: taken off while the page was open. `onRefused`: a tap did not get there, which may be why. */
function Keys({ match, live, gone, onRefused }: RemoteOf & { gone: boolean; onRefused: () => void }) {
  const colors = useColors();
  const scale = useScale();
  const { there, loaded, down: deaf, old, sending, tell } = useDesk(match.id);
  const now = useServerTime(strapEndsAt(there));
  const down = useSyncExternalStore(watchLine, lineDown) || deaf;
  // Or the first tap after a quiet over would take seconds.
  useKeepConnectionWarm(true);
  if (!loaded || !live.loaded) return <Screen>{down ? <Empty icon={CloudOff} title="No signal" note="The keys are here once it is back." /> : <Bones />}</Screen>;
  const on = onPicture(there, now, live.state, match);
  const { title, note } = inWords(on, there);
  const first = on[0];
  const off = first?.off ?? "Take it off";
  const wrong = gone || down;
  const dead = wrong || old;
  const says = gone ? "You no longer run the graphics of this match" : down ? "No signal. The keys come back by themselves" : old ? "Reconnecting" : sending ? `Sending: ${sending}` : note;
  const tap = (command: OverlayCommand, label: string) => void tell(command, label).then((got) => { if (!got) onRefused(); });
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Always in sight and always as high: what lies below stays under the thumb. */}
      <View style={{ backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <View style={{ width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
          <View>
            <T v="label" c="muted">On the picture now</T>
            <T testID="on-picture" v="title" c={dead ? "muted" : "foreground"} numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite">{title}</T>
            <View style={{ height: 40 * scale }}>
              <T testID="remote-says" v="small" c={wrong ? "danger" : "muted"} numberOfLines={2} adjustsFontSizeToFit accessibilityLiveRegion="polite">{says}</T>
            </View>
          </View>
          <View style={{ flexDirection: "row" }}>
            <Key id="take-off" label={off} note={null} what={title} look={sending === off ? "sending" : first && !dead ? "on" : "off"} busy={sending !== null} onTap={() => first && tap(first.command, off)} />
          </View>
        </View>
      </View>
      <Screen>
        <T v="label" c="muted">{`${match.team1.name} v ${match.team2.name}`}</T>
        {keysOf(there, now, live.state, match).map((group) => (
          <Fragment key={group.title}>
            <SectionTitle title={group.title} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {group.keys.map(({ id, label, look, note: why, command }) => (
                <Key key={id} id={`remote-${id}`} label={label} note={dead ? null : why} what={look} look={sending === label ? "sending" : dead ? "off" : look} busy={sending !== null} onTap={() => tap(command(), label)} />
              ))}
            </View>
          </Fragment>
        ))}
      </Screen>
    </View>
  );
}

interface KeyOf {
  id: string;
  label: string;
  note: string | null;
  look: "go" | "on" | "off" | "sending";
  /** All that a tap would do: once that has changed, the finger was meant for something else. */
  what: string;
  /** Something is on its way, this one or another. */
  busy: boolean;
  onTap: () => void;
}

const LOOK: Record<KeyOf["look"], Record<"fill" | "edge" | "ink" | "note", keyof Colors>> = {
  go: { fill: "card", edge: "input", ink: "foreground", note: "mutedText" },
  on: { fill: "primary", edge: "primary", ink: "onPrimary", note: "onPrimary" },
  sending: { fill: "muted", edge: "foreground", ink: "mutedText", note: "mutedText" },
  off: { fill: "muted", edge: "muted", ink: "mutedText", note: "mutedText" },
};

/** Large, for a thumb and the sun. Why it is grey is there to read, so not `disabled`, which fades. Two in a row, where the longest word fits. */
function Key({ id, label, note, look, what, busy, onTap }: KeyOf) {
  const colors = useColors();
  const scale = useScale();
  const { onPressIn, mayGo } = useAim(what);
  const { fill, edge, ink, note: small } = LOOK[look];
  const works = look === "go" || look === "on";
  const below = look === "sending" ? "Sending" : note;
  const press = () => {
    // Asked once for each tap, as it takes the touch with it.
    const may = mayGo();
    // Tapped twice, it is one.
    if (look === "sending") return;
    const goes = works && !busy && may === "go";
    play(goes ? "press" : "refused");
    if (goes) onTap();
  };
  return (
    <Press
      testID={id} shrink feel={null} ink={colors[ink]} unstable_pressDelay={SCROLL_DELAY} onPressIn={onPressIn} onPress={press}
      accessibilityLabel={[label, below].filter(Boolean).join(", ")} accessibilityState={{ disabled: !works, selected: look === "on", busy: look === "sending" }}
      style={{ flexGrow: 1, flexBasis: "45%", minWidth: 26 + 90 * scale, minHeight: 18 + 60 * scale, borderRadius: radius.md, borderWidth: 1, borderColor: colors[edge], backgroundColor: colors[fill] }}
      {...(works ? null : NO_RIPPLE)}
    >
      {/* Android passes over a key that says it is off, and finds only what is really there inside it. */}
      <View collapsable={false} style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 8 }}>
        <T v="strong" c={ink} center>{label}</T>
        {below ? <T v="small" c={small} center>{below}</T> : null}
      </View>
    </Press>
  );
}
