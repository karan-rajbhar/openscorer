import { Image } from "expo-image";
import { Platform, View } from "react-native";
import { useAct } from "@/data/use-act";
import type { Club } from "@/data/club";
import { Crest, pictureUrl } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { EntityHead } from "@/ui/entity";
import { go } from "@/ui/go";
import { Bone } from "@/ui/states";
import { radius, useColors } from "@/ui/theme";
import { joinClub } from "~/app/clubs/actions";
import type { ClubViewerInfo } from "~/app/clubs/club-viewer";
import { useAuth } from "~/lib/auth";
import { contactLinks } from "./club";
import { ContactRow } from "./contact-row";

const CREST = 76;
/** How much of the crest lies on the banner. */
const OVER = 36;

/** `viewer`: undefined while it is asked for, null for a visitor. */
export function ClubHead({ club, viewer }: { club: Club; viewer: ClubViewerInfo | null | undefined }) {
  const colors = useColors();
  const { user } = useAuth();
  const { act, busy } = useAct();
  const part = viewer?.isOwner ? "You own this club" : viewer?.isAdmin ? "You are an admin" : viewer?.isMember ? "You are a member" : null;
  const links = contactLinks(club, Platform.OS === "ios" ? "ios" : "android");
  // Its place is kept while it is asked for: no icon moves away under a finger.
  const join = part ? null : viewer === undefined ? (links.length ? <Bone height={44} width={76} round={22} /> : null) : (
    <Button
      testID="join-club" label="Join" busy={busy}
      {...(links.length ? { style: { minHeight: 44, paddingHorizontal: 24 } } : { wide: true })}
      onPress={() => (user ? void act(() => joinClub(club.id), `You are in ${club.name}`) : go("/sign-in"))}
    />
  );
  const banner = club.banner_url;
  return (
    <View style={{ gap: 12 }}>
      {banner ? (
        <Image source={{ uri: pictureUrl(banner, 640) }} contentFit="cover" transition={120} accessible={false} style={{ height: 104, borderRadius: radius.lg, backgroundColor: colors.soft }} />
      ) : null}
      <EntityHead
        title={club.name}
        note={[club.location, part].filter(Boolean).join(" · ")}
        top={Boolean(banner)}
        lead={
          // Over the picture's edge; the words stay on the page, where they can be read.
          <View style={banner ? { marginTop: -12 - OVER, borderWidth: 4, borderColor: colors.background, borderRadius: radius.md + 4 } : undefined}>
            <Crest name={club.name} short={club.short_name} url={club.logo_url} size={CREST} />
          </View>
        }
      />
      {links.length ? <ContactRow links={links}>{join}</ContactRow> : join}
    </View>
  );
}
