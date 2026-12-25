import { ChartColumn, CloudOff, Coffee, Handshake, MessageSquareText, Play, Swords, Table2, Trophy, UsersRound, Zap, type LucideIcon } from "lucide-react-native";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { NO_RIPPLE, useScale } from "@/auction/bar-parts";
import { serverAhead, watchServerClock } from "@/auction/server-clock";
import { play } from "@/bridge/haptics";
import { useTables } from "@/data/streams";
import { lineDown, watchLine } from "@/matches/line";
import { Chip } from "@/ui/chip";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors, type Colors } from "@/ui/theme";
import { useAim } from "~/components/auction/use-aim";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { useKeepConnectionWarm } from "~/lib/hooks/useKeepConnectionWarm";
import type { LiveSnapshot } from "~/lib/hooks/useLiveState";
import type { Match } from "~/lib/match-types";
import { KIND_SAYS, type DeskKind } from "~/lib/overlay/desk";
import { useDeskTime } from "~/lib/overlay/use-desk-time";
import { OwnWords, RunningText, WORDS } from "./on-stream";
import { Refused } from "./refused";
import { groupsOf, handful, inWords, onPicture, others, secondsLeft, type RemoteKey } from "./remote-words";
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

const Bones = () => <><Bone height={190} /><Bone height={81} /><Bone height={81} /><Bone height={81} /></>;

const ICON: Record<string, LucideIcon> = { players: UsersRound, scorecards: Table2, charts: ChartColumn, match: Swords, tournament: Trophy, breaks: Coffee, moments: Zap, sponsors: Handshake };

/** `gone`: taken off while the page was open. `onRefused`: a tap did not get there, which may be why. */
function Keys({ match, live, gone, onRefused }: RemoteOf & { gone: boolean; onRefused: () => void }) {
  const colors = useColors();
  const scale = useScale();
  const desk = useDesk(match.id);
  const { there, loaded, down: deaf, old, sending, tell } = desk;
  const now = useDeskTime(there, useSyncExternalStore(watchServerClock, serverAhead) ?? 0);
  const down = useSyncExternalStore(watchLine, lineDown) || deaf;
  const tables = useTables(match).data;
  const [stay, setStay] = useState(false);
  /** What the sheet shows, and still does on its way down. */
  const [view, setView] = useState("players");
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const [running, setRunning] = useState<string | null>(null);
  // Or the first tap after a quiet over would take seconds.
  useKeepConnectionWarm(true);
  if (!loaded || !live.loaded) return <Screen>{down ? <Empty icon={CloudOff} title="No signal" note="The keys are here once it is back." /> : <Bones />}</Screen>;
  const at = { doc: there, now, live: live.state, match, tables };
  const on = onPicture(at);
  const { title, note } = inWords(on, there);
  const first = on[0];
  const off = first?.off ?? "Take it off";
  const wrong = gone || down;
  const dead = wrong || old;
  const says = gone ? "You no longer run the graphics of this match" : down ? "No signal. The keys come back by themselves" : old ? "Reconnecting" : sending ? `Sending: ${sending}` : note;
  const left = first && !dead ? secondsLeft(first.ends, now) : null;
  const tap = (command: OverlayCommand, label: string) => void tell(command, label).then((got) => { if (!got) onRefused(); });
  const groups = groupsOf(at, stay);
  const more = others(at);
  const group = groups.find((g) => g.id === view);
  const show = (id: string) => { setView(id); setOpen(true); };
  /** `where` it stands: the handful is in its group too. */
  const key = (where: string, { id, label, name, kind, look, note: below, command, hold }: RemoteKey, wide = false) => (
    <Key
      key={id} id={`${where}-${id}`} wide={wide} label={label} name={name} kind={kind} note={dead ? null : below} what={look} look={sending === name ? "sending" : dead ? "off" : look} busy={sending !== null}
      onTap={() => tap(command(stay), name)} onHold={hold && (() => tap(hold(), name))}
    />
  );
  const takeOff = (id: string, below: string | null) => <Key id={id} wide label={off} name={off} note={below} what={title} look={sending === off ? "sending" : first && !dead ? "on" : "off"} busy={sending !== null} onTap={() => first && tap(first.command, off)} />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Always in sight and always as high: what lies below stays under the thumb. */}
      <View style={{ backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <View style={{ width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
          <View>
            <T v="label" c="muted">On the picture now</T>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <T testID="on-picture" v="title" c={dead ? "muted" : "foreground"} numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite" style={{ flex: 1 }}>{title}</T>
              {/* Not read out each second. */}
              {left ? <T testID="goes-in" v="heading" c="muted" figures importantForAccessibility="no" accessibilityElementsHidden>{left}</T> : null}
            </View>
            <View style={{ height: 40 * scale }}>
              <T testID="remote-says" v="small" c={wrong ? "danger" : "muted"} numberOfLines={2} adjustsFontSizeToFit accessibilityLiveRegion="polite">{says}</T>
            </View>
          </View>
          {takeOff("take-off", null)}
        </View>
      </View>
      <Screen>
        <View style={{ gap: 8 }}>
          <T v="label" c="muted">{`${match.team1.name} v ${match.team2.name}`}</T>
          <Kinds />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{handful(groups).map((k) => key("remote", k))}</View>
        <List>
          <SwitchRow testID="stay" title="Until I take it off" note="Else a card goes after 20 seconds and a line after 8. Or hold a key: that one stays." noteLines={0} on={stay} onToggle={() => setStay(!stay)} />
        </List>
        <SectionTitle title="All graphics" />
        <List>
          {groups.map((g) => <Row key={g.id} testID={`group-${g.id}`} icon={ICON[g.id]} title={g.title} note={g.note} end={g.on ? <Chip tone="soft" label="On" /> : undefined} onPress={() => show(g.id)} />)}
          <Row testID="group-words" icon={MessageSquareText} title={WORDS} note="A line, or text that runs along the bottom" onPress={() => show("words")} />
        </List>
        <SectionTitle title="For all of it" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{[more.hold, more.clear].map((k) => key("remote", k))}</View>
      </Screen>
      <Sheet open={open} onClose={() => setOpen(false)} title={group?.title ?? WORDS} note={group?.says ?? "They stay until you take them off"} footer={takeOff("sheet-take-off", dead ? says : [title, left].filter(Boolean).join(", "))}>
        {group ? group.parts.map((part) => (
          <Fragment key={part.title}>
            {part.title ? <SectionTitle title={part.title} /> : null}
            <View style={{ gap: 8 }}>
              {part.keys.map((k) => key("desk", k, true))}
              {group.id === "sponsors" ? key("desk", more.next, true) : null}
            </View>
          </Fragment>
        )) : <><OwnWords desk={desk} words={words} onWords={setWords} onShown={() => setOpen(false)} /><RunningText desk={desk} text={running} onText={setRunning} /></>}
      </Sheet>
    </View>
  );
}

/** Where on the picture it goes: all over it, a line at its foot, or a moment that plays. */
function Where({ kind, ink }: { kind: DeskKind; ink: string }) {
  const scale = useScale();
  return (
    <View style={{ width: 20 * scale, height: 13 * scale, borderRadius: 3, borderWidth: 1.5, borderColor: ink, backgroundColor: kind === "full" ? ink : undefined, alignItems: "center", justifyContent: kind === "line" ? "flex-end" : "center", paddingBottom: kind === "line" ? 2 : 0 }}>
      {kind === "line" ? <View style={{ width: "70%", height: 2.5 * scale, backgroundColor: ink }} /> : null}
      {kind === "moment" ? <Play size={8 * scale} color={ink} fill={ink} /> : null}
    </View>
  );
}

/** What the drawings on the keys mean, once for all of them. Who hears the screen is told at each key. */
function Kinds() {
  const colors = useColors();
  return (
    <View testID="kinds" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 }}>
      {(Object.keys(KIND_SAYS) as DeskKind[]).map((kind) => (
        <View key={kind} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Where kind={kind} ink={colors.mutedText} />
          <T v="small" c="muted">{KIND_SAYS[kind]}</T>
        </View>
      ))}
    </View>
  );
}

interface KeyOf {
  id: string;
  label: string;
  /** For who hears the screen: the label alone may stand there three times. */
  name: string;
  /** Drawn at its end. */
  kind?: DeskKind | null;
  note: string | null;
  look: "go" | "on" | "off" | "sending";
  /** All that a tap would do: once that has changed, the finger was meant for something else. */
  what: string;
  /** Something is on its way, this one or another. */
  busy: boolean;
  /** One in a row, else two. */
  wide?: boolean;
  onTap: () => void;
  onHold?: (() => void) | null;
}

const LOOK: Record<KeyOf["look"], Record<"fill" | "edge" | "ink" | "note", keyof Colors>> = {
  go: { fill: "card", edge: "input", ink: "foreground", note: "mutedText" },
  on: { fill: "primary", edge: "primary", ink: "onPrimary", note: "onPrimary" },
  sending: { fill: "muted", edge: "foreground", ink: "mutedText", note: "mutedText" },
  off: { fill: "muted", edge: "muted", ink: "mutedText", note: "mutedText" },
};
const HOLDS = [{ name: "longpress", label: "Leave it there until I take it off" }];

/**
 * Large, for a thumb and the sun, and always as high, whatever stands on it:
 * the one below stays where it is. Why it is grey is there to read, so not
 * `disabled`, which fades. Two in a row, where the longest word fits.
 */
function Key({ id, label, name, kind, note, look, what, busy, wide = false, onTap, onHold }: KeyOf) {
  const colors = useColors();
  const scale = useScale();
  const { onPressIn, mayGo } = useAim(what);
  const { fill, edge, ink, note: small } = LOOK[look];
  const works = look === "go" || look === "on";
  const below = look === "sending" ? "Sending" : note;
  const press = (act: () => void) => {
    // Asked once for each tap, as it takes the touch with it.
    const may = mayGo();
    // Tapped twice, it is one.
    if (look === "sending") return;
    const goes = works && !busy && may === "go";
    play(goes ? "press" : "refused");
    if (goes) act();
  };
  const held = works && onHold ? () => press(onHold) : undefined;
  const where = kind ? <Where kind={kind} ink={colors[small]} /> : null;
  return (
    <Press
      testID={id} shrink feel={null} ink={colors[ink]} unstable_pressDelay={SCROLL_DELAY} onPressIn={onPressIn} onPress={() => press(onTap)} onLongPress={held}
      accessibilityLabel={[name, kind && KIND_SAYS[kind], below].filter(Boolean).join(", ")} accessibilityState={{ disabled: !works, selected: look === "on", busy: look === "sending" }}
      accessibilityActions={held && HOLDS} onAccessibilityAction={held}
      style={{ ...(wide ? null : { flexGrow: 1, flexBasis: "45%", minWidth: 26 + 90 * scale }), height: 18 + (wide ? 43 : 63) * scale, borderRadius: radius.md, borderWidth: 1, borderColor: colors[edge], backgroundColor: colors[fill] }}
      {...(works ? null : NO_RIPPLE)}
    >
      {/* Android passes over a key that says it is off, and finds only what is really there inside it. */}
      {wide ? (
        <View collapsable={false} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12 }}>
          <View style={{ flex: 1 }}>
            <T v="strong" c={ink} numberOfLines={1} adjustsFontSizeToFit>{label}</T>
            {below ? <T v="small" c={small} numberOfLines={1} adjustsFontSizeToFit>{below}</T> : null}
          </View>
          {where}
        </View>
      ) : (
        <View collapsable={false} style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
          <T v="strong" c={ink} center numberOfLines={1} adjustsFontSizeToFit>{label}</T>
          {/* The label needs the whole width at 320 px: the drawing stands under it. */}
          <View style={{ maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 6 }}>
            {where}
            {below ? <T v="small" c={small} center numberOfLines={2} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{below}</T> : null}
          </View>
        </View>
      )}
    </Press>
  );
}
