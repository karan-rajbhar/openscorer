import { router, useIsFocused, useLocalSearchParams, type Href } from "expo-router";
import { Link2Off, Send } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Share, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { claimTitle, effectLine, spentLink, standsLine } from "@/claims/claims";
import { drop, useKept } from "@/claims/kept";
import { Moving, remind } from "@/claims/my-claim";
import { Portrait } from "@/claims/portrait";
import { useThatsMe } from "@/claims/use-thats-me";
import { useMyClaims, useOpenedLink } from "@/data/claims";
import { Button } from "@/ui/button";
import { Dock } from "@/ui/dock";
import { go } from "@/ui/go";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { takePlayerLink } from "~/app/players/claims";
import { useAuth } from "~/lib/auth";
import type { MyClaim, NamedPlayer } from "~/lib/claims/types";
import { linkText, runsToo } from "~/lib/claims/words";

/**
 * A player's own link, sent by whoever runs their team: who it is, and one
 * button. Sending it was the yes, so nobody is asked again.
 */
export default function Join() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { user } = useAuth();
  const uid = user?.id ?? "";
  const { mine } = useKept(uid);
  /** The phone need not remember it once it is on this page (`Stands`), but the page has to. */
  const [done, setDone] = useState<MyClaim | null>(null);
  const query = useOpenedLink(token);
  if (!query.data) {
    return (
      <Screen>
        {loadState(query) === "failed" ? <CouldNotLoad what="this link" error={query.error} onRetry={() => void query.refetch()} /> : (
          <View style={{ alignItems: "center", gap: 18, paddingTop: 12 }}><Bone height={112} width={112} round={56} /><Bone height={34} width="60%" /><Bone height={90} round={radius.lg} /></View>
        )}
      </Screen>
    );
  }
  const { link, claim: asked } = query.data;
  const { player, state } = link;
  const claim = mine.find((c) => c.player.id === player?.id) ?? done ?? asked;
  if (claim?.state === "done" && claim !== done) setDone(claim);
  if (claim) return <Stands key={claim.state} uid={uid} claim={claim} />;
  if (player && state === "open") return <IsThisYou token={token} player={player} />;
  if (player && state === "own") return <SendOn token={token} player={player} />;
  return <Screen><Empty icon={Link2Off} {...spentLink(link)} action="Look for your name" onAction={() => go("/join")} /></Screen>;
}

function IsThisYou({ token, player }: { token: string; player: NamedPlayer }) {
  const { user } = useAuth();
  const { say, busy, problem } = useThatsMe(player, () => takePlayerLink(token));
  return (
    <>
      <Screen contentContainerStyle={{ paddingBottom: 16 }}><Portrait player={player} tag="Is this you?" line={effectLine(player)} /></Screen>
      <Dock problem={problem}>
        {/* A phone is passed around: whose it all becomes is said before, not after. */}
        <T v="small" c="muted" center>{user ? `Signed in as ${user.user_metadata.full_name ?? user.email}` : "You sign in with Google next"}</T>
        <Button testID="thats-me" wide label="That's me" busy={busy} onPress={say} />
      </Dock>
    </>
  );
}

/** Opened by who made it. */
function SendOn({ token, player }: { token: string; player: NamedPlayer }) {
  const send = () => void Share.share({ message: linkText(player, `${SITE_URL}/join/${token}`) }).catch(() => undefined);
  const line = ["Send it on: whoever opens it and signs in is them.", runsToo(player, "Whoever opens it")].filter(Boolean).join(" ");
  return (
    <>
      <Screen contentContainerStyle={{ paddingBottom: 16 }}><Portrait player={player} tag="This link is for" line={line} /></Screen>
      <Dock><Button testID="send-on" wide icon={Send} label="Send it on" onPress={send} /></Dock>
    </>
  );
}

/** Said: theirs at once, or somebody has to say yes first, as the names are too different. */
function Stands({ uid, claim }: { uid: string; claim: MyClaim }) {
  const { id, player, state } = claim;
  const { full_name: name, avatar_url: photo } = useAuth().user?.user_metadata ?? {};
  const done = state === "done";
  const { query } = useMyClaims(useIsFocused());
  // Said here, in full: neither Home nor their page need say it again.
  useEffect(() => { if (done) drop(uid, id); }, [done, uid, id]);
  return (
    <>
      <Screen refresh={query.refetch} contentContainerStyle={{ paddingBottom: 16 }}>
        <Portrait player={player} tag={claimTitle(claim)} line={standsLine(claim)} now={done ? { name: name ?? player.name, photo } : undefined} />
        <Moving claim={claim} />
      </Screen>
      <Dock>
        {state === "asked" ? <Button testID="remind" wide icon={Send} label="Remind them" onPress={() => remind(claim)} />
          : state === "refused" ? <Button testID="look-on" wide label="Look for another name" onPress={() => router.replace("/join" as Href)} />
          : <Button testID="see-mine" wide label="See your page" onPress={() => router.replace(`/players/${uid}` as Href)} />}
      </Dock>
    </>
  );
}
