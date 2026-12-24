import { Share2, UserPlus } from "lucide-react-native";
import { useRef, useState } from "react";
import { FlatList, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SITE_URL } from "@/bridge/env";
import { useKeptFresh } from "@/data/in-front";
import { LIVE_MS } from "@/data/matches";
import { useSend } from "@/tournaments/send";
import { Divider } from "@/ui/card";
import { SearchField } from "@/ui/field";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { usePull } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { setAuctionRegistrationOpen } from "~/app/tournaments/auction-actions";
import { auctionRegistrationMessage, auctionRegistrationPath } from "~/components/auction/registration-message";
import { MAX_LISTED_DECIDED, type AuctionRegistration } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { whyNotDone } from "~/lib/network-error";
import { textHas } from "~/lib/utils";
import { ToTournament } from "../entry";
import { useHost } from "../register-data";
import type { LiveAuction } from "../use-live-auction";
import { useRegistrations } from "./registration-data";
import { RegistrationSheet, useTurns } from "./registration-sheet";
import { decidedNote, sentNote, waitingSaid } from "./registration-words";

/** From nine on one looks for a name and not through the list. */
const FEW = 8;

/** The names players send in by a link, and what becomes of them. They are not live: read again on coming back, by pulling down and after each decision. */
export function Registration({ now }: { now: LiveAuction }) {
  const { id } = now;
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const page = useRef<FlatList<AuctionRegistration>>(null);
  const { room } = useKeyboardRoom(page);
  const host = useHost(id).data;
  const query = useRegistrations(id);
  const { refresh, now: read } = useKeptFresh([[query, LIVE_MS]]);
  const pull = usePull(refresh);
  const over = now.status === "finished";
  const turns = useTurns(query.data, useAuth().user?.id ?? "", over);
  const { open, toggle } = useSwitch(now);
  const [typed, setTyped] = useState("");
  const words = typed.trim();
  const waiting = (query.data ?? []).filter((r) => r.status === "pending");
  const shown = waiting.filter((r) => textHas(r.name, words));
  const state = loadState(query);
  const share = () => Share.share({ message: auctionRegistrationMessage(host?.name ?? now.auction.name, `${SITE_URL}${auctionRegistrationPath(id)}`) }).catch(() => undefined);
  return (
    <>
      <FlatList
        ref={page}
        data={shown}
        keyExtractor={(r) => r.id}
        renderItem={({ item, index }) => {
          const [top, bottom] = [index === 0 ? radius.lg : 0, index === shown.length - 1 ? radius.lg : 0];
          return (
            <View style={{ backgroundColor: colors.card, overflow: "hidden", borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom }}>
              {index > 0 && <Divider inset={16} />}
              <Row testID={`sent-${item.name}`} title={item.name} note={sentNote(item, read)} noteLines={0} onPress={over ? undefined : () => turns.begin(waiting, item)} />
            </View>
          );
        }}
        refreshControl={pull}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={ON_DRAG}
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: 16, paddingBottom: Math.max(inset.bottom, room) + 32, width: "100%", maxWidth: 720, alignSelf: "center" }}
        ListHeaderComponent={
          <View style={{ gap: 12, paddingBottom: 12 }}>
            {over ? <T c="muted">The auction is over. Nobody can send in a name or be added now.</T> : (
              <List>
                <SwitchRow testID="registration-open" title="Players can send in their names" note="By a link. You decide who gets in" on={open} onToggle={toggle} />
                {open ? <Row testID="registration-link" icon={Share2} title="Send the link" note="Nobody has to sign in for it" onPress={() => void share()} /> : null}
              </List>
            )}
            {waiting.length > 0 ? <SectionTitle title={waitingSaid(waiting.length)} /> : null}
            {waiting.length > FEW || words ? <SearchField value={typed} onChange={setTyped} placeholder="Find a name" /> : null}
          </View>
        }
        ListEmptyComponent={
          state === "failed" ? <CouldNotLoad what="the names" error={query.error} onRetry={() => void query.refetch()} />
          : state === "loading" ? <View style={{ gap: 8 }}>{[1, 2, 3].map((n) => <Bone key={n} height={72} round={radius.lg} />)}</View>
          : words ? <T c="muted" center style={{ padding: 16 }}>Nobody of this name is waiting</T>
          : query.data?.length ? <T c="muted" center style={{ padding: 16 }}>Nobody is waiting</T>
          : open && !over ? <Empty icon={UserPlus} title="No names yet" note="Send the link to your group. Each name waits here until you decide." /> : undefined
        }
        ListFooterComponent={
          <View style={{ gap: 14, paddingTop: 14 }}>
            <Decided rows={(query.data ?? []).filter((r) => r.status !== "pending").sort((a, b) => b.updated_at.localeCompare(a.updated_at))} now={now} read={read} />
            <ToTournament now={now} />
          </View>
        }
      />
      <RegistrationSheet now={now} turns={turns} clubId={host?.club_id ?? null} />
    </>
  );
}

/** Turned at once. What the auction says counts again as soon as it says the same, or the server has refused. */
function useSwitch({ id, auction }: LiveAuction) {
  const [asked, setAsked] = useState<boolean | null>(null);
  const { send } = useSend(`${id} registration`);
  if (asked === auction.registration_open) setAsked(null);
  const open = asked ?? auction.registration_open;
  const turn = async () => {
    setAsked(!open);
    const answer = await setAuctionRegistrationOpen(id, !open).catch((e) => ({ error: whyNotDone(e) }));
    if (answer.error !== null) setAsked(null);
    return answer;
  };
  return { open, toggle: () => void send("open", turn, undefined, true) };
}

/** Who is decided about, folded: one looks there only for a mistake, and that was the last thing one did. */
function Decided({ rows, now, read }: { rows: AuctionRegistration[]; now: LiveAuction; read: Date }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <>
      <SectionTitle title="Decided" action={open ? "Hide" : "Show"} onAction={() => setOpen(!open)} />
      {open ? (
        <>
          <T v="small" c="muted">{rows.length < MAX_LISTED_DECIDED ? "Added by mistake? Take them out under Players." : "These are some of them. All who were added are under Players."}</T>
          <List>{rows.map((r) => <Row key={r.id} title={r.name} note={decidedNote(r, now.pool?.players ?? [], read)} noteLines={0} />)}</List>
        </>
      ) : null}
    </>
  );
}
