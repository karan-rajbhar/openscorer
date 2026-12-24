import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowRight } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { toast } from "@/bridge/toast";
import { stillToAnswer } from "@/data/claims";
import { useUnderWay } from "@/data/under-way";
import { readListsAgain } from "@/data/list-query";
import { useSending } from "@/data/use-sending";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { isLong } from "@/ui/entity";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { isTryAgain } from "~/app/matches/errors";
import { answerClaim } from "~/app/players/claims";
import { useAuth } from "~/lib/auth";
import type { ClaimToAnswer } from "~/lib/claims/types";
import { becomesTheirs, isItThem, playerLine, saidNoLine } from "~/lib/claims/words";
import { NETWORK_ERROR_MESSAGE, whyNotDone } from "~/lib/network-error";
import { answering, mayPass } from "./carry";
import { answerSaid, askedLine, figuresLine, lastPlayedLine, leftToAnswer, matchesLine, noMeans } from "./claims";
import { keepYes } from "./kept";
import { forgetLink } from "./link";

/** For who comes by a reminder and is not signed in. Who it is, only whoever runs the team is told. */
export function SignInToAnswer() {
  const { user, loading } = useAuth();
  if (user || loading) return null;
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <T v="strong">Somebody waits for your yes</T>
      <Button testID="sign-in-to-answer" wide label="Sign in" onPress={() => go("/sign-in?known=1")} />
    </Card>
  );
}

/** Who says to be a player of theirs. A tap hands over all of them, that one first. `most`: no more rows than that. */
export function ToAnswer({ claims, onOpen, most = claims.length }: { claims: readonly ClaimToAnswer[]; onOpen: (claims: ClaimToAnswer[]) => void; most?: number }) {
  if (!claims.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title="Waiting for your answer" action={claims.length > most ? `All ${claims.length}` : undefined} onAction={() => onOpen([...claims])} />
      <List>
        {claims.slice(0, most).map((c) => <Asked key={c.id} claim={c} onPress={() => onOpen([c, ...claims.filter((other) => other.id !== c.id)])} />)}
      </List>
    </View>
  );
}

function Asked({ claim: { id, who, player }, onPress }: { claim: ClaimToAnswer; onPress: () => void }) {
  const colors = useColors();
  // Its sheet can be closed long before the answer is there.
  const sending = useUnderWay((all) => Boolean(all[answering(id)]));
  return (
    <Row
      testID={`asks-${who.name}`} title={isItThem(who.name, player)} titleLines={5} note={sending ? "Your answer is on its way" : playerLine(player)}
      lead={<Avatar name={who.name} url={who.photo} size={44} />} end={sending ? <ActivityIndicator color={colors.brand} /> : undefined} disabled={sending} onPress={onPress}
    />
  );
}

/** One of the two: what they are here as, and what they have played. */
function Person({ tag, name, photo, lines, stacked }: { tag: string; name: string; photo: string | null; lines: (string | null)[]; stacked: boolean }) {
  return (
    <Card style={{ flex: stacked ? undefined : 1, minWidth: 0, padding: 12, gap: 10, flexDirection: stacked ? "row" : "column", alignItems: "center" }}>
      <Avatar name={name} url={photo} size={stacked ? 56 : 72} />
      <View accessible style={{ flex: stacked ? 1 : undefined, minWidth: 0, gap: 2 }}>
        <T v="tiny" c="muted" center={!stacked}>{tag}</T>
        <T v="strong" center={!stacked}>{name}</T>
        {lines.filter(Boolean).map((line) => <T key={line} v="small" c="muted" figures center={!stacked}>{line}</T>)}
      </View>
    </Card>
  );
}

/** Both beside each other. One below the other where a name would be cut in two: a narrow phone, large text, a long name. */
function TheTwo({ claim: { who, player } }: { claim: ClaimToAnswer }) {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / Math.min(fontScale, 1.4) < 340 || isLong(who.name) || isLong(player.name);
  const To = stacked ? ArrowDown : ArrowRight;
  return (
    <View style={{ flexDirection: stacked ? "column" : "row", alignItems: "stretch", gap: 8 }}>
      <Person stacked={stacked} tag="Added by name" name={player.name} photo={player.photo} lines={[figuresLine(player), lastPlayedLine(player)]} />
      <View style={{ alignSelf: "center" }}><To size={20} color={colors.mutedText} /></View>
      <Person stacked={stacked} tag="Has an account" name={who.name} photo={who.photo} lines={[who.username && `@${who.username}`, matchesLine(who.matches)]} />
    </View>
  );
}

/** A second tap sooner than this was meant for the one before. */
const TURN_MS = 500;

/** Yes or no to the first of them; `onLeft`: the others. What a yes moves goes on without them (`CarryOn`). */
function YesOrNo({ claims, onLeft }: { claims: readonly ClaimToAnswer[]; onLeft: (left: ClaimToAnswer[]) => void }) {
  const claim = claims[0]!;
  const queries = useQueryClient();
  const uid = useAuth().user?.id ?? "";
  const { busy, there, once } = useSending(answering(claim.id));
  /** A no is asked about once more: `sure`. `since`: when what is asked now came up. */
  const [{ sure, since }, setTurn] = useState(() => ({ sure: false, since: Date.now() }));
  const tooSoon = () => Date.now() - since < TURN_MS;
  const turnTo = (sure: boolean) => { if (!tooSoon()) setTurn({ sure, since: Date.now() }); };
  const answer = async (yes: boolean) => {
    if (tooSoon()) return;
    const said = await once(yes ? "yes" : "no", async () => {
      const heard = await answerClaim(claim.id, yes).catch((e) => ({ data: null, error: whyNotDone(e) }));
      // It may have got there all the same, or not be one to answer any more.
      return heard.data ? heard : { ...heard, open: await stillToAnswer(queries, uid) };
    });
    // On its way already.
    if (!said) return;
    if (!said.data) {
      const { error, open } = said;
      const gone = open !== null && !open.includes(claim.id);
      const got = gone && mayPass(error);
      // The server has it, whatever was heard of it: this phone sees a yes through.
      if (got && yes) keepYes(uid, claim.id, "moving");
      if (got && !yes) forgetLink(uid, claim.player.id);
      // Nothing is left to try again, unless it says what is to be put right first.
      if (got && (error === NETWORK_ERROR_MESSAGE || isTryAgain(error))) toast.success(`Your ${yes ? "yes" : "no"} got there.`);
      else toast.error(error);
      if (gone && there.current) onLeft(claims.filter((c) => open.includes(c.id)));
      return;
    }
    const { state } = said.data;
    // Somebody else was faster: that is news, not what they wanted.
    (yes && state === "refused" ? toast.info : toast.success)(answerSaid(claim, yes, state));
    queries.setQueriesData<ClaimToAnswer[]>({ queryKey: ["to-answer", uid] }, (list) => list && leftToAnswer(list, claim, state));
    // Only now, with nothing under way for it any more: `CarryOn` takes over from here.
    keepYes(uid, claim.id, state);
    if (state === "refused") forgetLink(uid, claim.player.id);
    if (state === "done") void readListsAgain(queries, "matchDetail");
    if (there.current) onLeft(leftToAnswer(claims, claim, state));
  };
  return (
    <>
      {/* Not among what scrolls: it cannot be taken back. */}
      <T v="small" accessibilityLiveRegion="polite">{sure ? noMeans(claim) : becomesTheirs(claim.player, claim.who.name)}</T>
      {sure ? (
        <>
          <Button testID="sure-no" wide look="danger" label="No, someone else" busy={busy === "no"} disabled={busy !== null} onPress={() => void answer(false)} />
          <Button testID="go-back" wide look="ghost" label="Go back" disabled={busy !== null} onPress={() => turnTo(false)} />
        </>
      ) : (
        <>
          <Button testID="answer-yes" wide label="Yes, it is" busy={busy === "yes"} disabled={busy !== null} onPress={() => void answer(true)} />
          <Button testID="answer-no" wide look="outline" label="No, someone else" busy={busy === "no"} disabled={busy !== null} onPress={() => turnTo(true)} />
        </>
      )}
    </>
  );
}

/**
 * What a sheet shows for the first of `claims`. Answered, the next one takes
 * its place: after a link to the whole team it is a tap for each of them.
 */
export function answerShown(claims: readonly ClaimToAnswer[], onLeft: (left: ClaimToAnswer[]) => void) {
  const claim = claims[0]!;
  const saidNo = saidNoLine(claim);
  return {
    title: isItThem(claim.who.name, claim.player),
    note: askedLine(claim, claims.length - 1),
    body: <>{saidNo ? <T v="label">{saidNo}</T> : null}<TheTwo claim={claim} /></>,
    footer: <YesOrNo key={claim.id} claims={claims} onLeft={onLeft} />,
  };
}

/** After a link to a whole team there may be ten: Home has other things to show. */
const ON_HOME = 3;

/** The same on Home, which has no sheet of its own. */
export function AsksOnHome({ claims }: { claims: readonly ClaimToAnswer[] }) {
  const [sheet, setSheet] = useState<{ open: boolean; claims: ClaimToAnswer[] }>({ open: false, claims: [] });
  const close = () => setSheet((s) => ({ ...s, open: false }));
  const { title, note, body, footer } = sheet.claims.length ? answerShown(sheet.claims, (left) => (left.length ? setSheet({ open: true, claims: left }) : close())) : { title: "", note: null, body: null, footer: null };
  return (
    <>
      <ToAnswer most={ON_HOME} claims={claims} onOpen={(all) => setSheet({ open: true, claims: all })} />
      <Sheet open={sheet.open} onClose={close} title={title} note={note} footer={footer}>{body}</Sheet>
    </>
  );
}
