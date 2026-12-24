import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { Send, X } from "lucide-react-native";
import { Share, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { toast } from "@/bridge/toast";
import { useMyClaims } from "@/data/claims";
import { useSending } from "@/data/use-sending";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { withdrawClaim } from "~/app/players/claims";
import { useAuth } from "~/lib/auth";
import type { MyClaim } from "~/lib/claims/types";
import { claimLine, reminderText } from "~/lib/claims/words";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { saying } from "./carry";
import { claimTitle } from "./claims";
import { drop, isOver, type Kept } from "./kept";

/** To whoever has to say yes, in the chat where they are asked anything else. */
export const remind = (claim: MyClaim) => void Share.share({ message: reminderText(claim, SITE_URL) }).catch(() => undefined);

/** How far the matches are, while they are moved; and why they are not. */
export function Moving({ claim: { state, moved, player, trouble } }: { claim: Kept["mine"][number] }) {
  const colors = useColors();
  if (state !== "moving") return null;
  return (
    <>
      {player.matches ? (
        // The line above says it in figures.
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" }}>
          <View style={{ width: `${Math.min(100, (moved / player.matches) * 100)}%`, height: 6, backgroundColor: colors.brand }} />
        </View>
      ) : null}
      {trouble ? <T v="small" c="danger">{trouble}</T> : null}
    </>
  );
}

/**
 * How one's own "That's me" stands: who still has to say yes, and what one can
 * do meanwhile. It asks by itself, on whatever page it is. Over, it is said
 * until it was read. `way`: with the way to the figures, where they are not in
 * sight.
 */
export function MyClaimCard({ claim, way = true }: { claim: Kept["mine"][number]; way?: boolean }) {
  const queries = useQueryClient();
  const uid = useAuth().user?.id ?? "";
  useMyClaims(useIsFocused());
  const { busy, once } = useSending(saying(claim.player.id));
  const putAway = () => drop(uid, claim.id);
  const takeBack = () => void once("back", async () => {
    const { error } = await withdrawClaim(claim.id).catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
    if (!error) return putAway();
    toast.error(error);
    // It may have been answered just now.
    void queries.invalidateQueries({ queryKey: ["my-claims"] });
  });
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={claim.player.name} url={claim.player.photo} size={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong">{claimTitle(claim)}</T>
          <T v="small" c="muted" figures>{claimLine(claim)}</T>
        </View>
        {isOver(claim) ? <View style={{ alignSelf: "flex-start", marginTop: -10, marginRight: -10 }}><IconButton icon={X} label="Put this away" onPress={putAway} /></View> : null}
      </View>
      <Moving claim={claim} />
      {claim.state === "asked" || claim.state === "waits" ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {claim.state === "asked" ? <Button testID="remind" size="sm" look="soft" icon={Send} label="Remind them" onPress={() => remind(claim)} /> : null}
          {/* Alone, its words start where the card's do: it has no edge to see. */}
          <Button testID="take-back" size="sm" look="ghost" label="Take it back" busy={busy === "back"} disabled={busy !== null} onPress={takeBack} style={claim.state === "waits" && { marginLeft: -14 }} />
        </View>
      ) : claim.state === "done" && way ? <Button testID="see-mine" size="sm" look="soft" label="See your page" onPress={() => { putAway(); go(`/players/${uid}`); }} /> : null}
    </Card>
  );
}
