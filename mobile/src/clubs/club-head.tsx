import { Image } from "expo-image";
import { View } from "react-native";
import { useAct } from "@/data/use-act";
import type { Club } from "@/data/club";
import { Crest, pictureUrl } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { joinClub } from "~/app/clubs/actions";
import type { ClubViewerInfo } from "~/app/clubs/club-viewer";
import { useAuth } from "~/lib/auth";
import { ContactRow } from "./contact-row";

const CREST = 76;

/** `viewer`: undefined while it is asked for, null for a visitor. */
export function ClubHead({ club, viewer }: { club: Club; viewer: ClubViewerInfo | null | undefined }) {
  const colors = useColors();
  const { user } = useAuth();
  const { act, busy } = useAct();
  const part = viewer?.isOwner ? "You own this club" : viewer?.isAdmin ? "You are an admin" : viewer?.isMember ? "You are a member" : null;
  return (
    <View style={{ gap: 14 }}>
      {club.banner_url ? (
        <Image source={{ uri: pictureUrl(club.banner_url, 640) }} contentFit="cover" transition={120} accessible={false} style={{ height: 116, borderRadius: radius.lg, backgroundColor: colors.soft }} />
      ) : null}
      <View style={{ flexDirection: "row", alignItems: club.banner_url ? "flex-end" : "center", gap: 14 }}>
        {/* Over the picture's edge; the words stay on the page, where they can be read. */}
        <View style={club.banner_url ? { marginTop: -44, borderWidth: 4, borderColor: colors.background, borderRadius: radius.md + 4 } : undefined}>
          <Crest name={club.name} short={club.short_name} url={club.logo_url} size={CREST} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="title" accessibilityRole="header" numberOfLines={2}>{club.name}</T>
          {club.location ? <T v="small" c="muted" numberOfLines={2}>{club.location}</T> : null}
          {part ? <T v="small" c="muted">{part}</T> : null}
        </View>
      </View>
      {viewer !== undefined && !part ? (
        <Button testID="join-club" wide label="Join" busy={busy} onPress={() => (user ? void act(() => joinClub(club.id), `You are in ${club.name}`) : go("/sign-in"))} />
      ) : null}
      <ContactRow club={club} />
    </View>
  );
}
