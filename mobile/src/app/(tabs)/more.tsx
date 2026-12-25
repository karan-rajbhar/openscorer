import { useScrollToTop } from "expo-router";
import { LogIn, Mail, Search, Settings, Share2, Users, UserRound, UsersRound } from "lucide-react-native";
import { useRef, type ComponentRef } from "react";
import { ScrollView, Share } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { ReportsRow } from "@/reports/reports-row";
import { Avatar } from "@/ui/avatar";
import { EntityCard } from "@/ui/entity";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { ScreenTitle, useTabInsets } from "@/ui/screen";
import { useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { OFFICER, SUPPORT_EMAIL } from "~/lib/legal/text";

/** The site: the app is in no store yet. */
const tellSomebody = () => void Share.share({ message: `Score your cricket matches ball by ball, and follow others as they are played: OpenScorer\n${SITE_URL}` }).catch(() => undefined);

export default function More() {
  const colors = useColors();
  const inset = useTabInsets();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(page);
  const { user } = useAuth();
  const name = user?.user_metadata.full_name ?? "You";
  return (
    <ScrollView ref={page} style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, paddingTop: inset.top + 12, paddingBottom: inset.bottom + 32, gap: 16, width: "100%", maxWidth: 720, alignSelf: "center" }}>
      <ScreenTitle title="More" />
      {user && <EntityCard title={name} note="Your player page" lead={<Avatar name={name} url={user.user_metadata.avatar_url} size={52} />} onPress={() => go(`/players/${user.id}`)} />}
      <ReportsRow />
      <List>
        <Row icon={UsersRound} title="Teams" onPress={() => go("/teams")} />
        <Row icon={Users} title="Players" onPress={() => go("/players")} />
        <Row icon={Search} title="Search everything" onPress={() => go("/search")} />
      </List>
      <List>
        {user ? <Row icon={UserRound} title="Edit your profile" note="Photo, name, how you bat and bowl" onPress={() => go("/players/edit")} /> : <Row icon={LogIn} title="Sign in" onPress={() => go("/sign-in")} />}
        <Row icon={Settings} title="Settings" onPress={() => go("/settings")} />
        <Row testID="tell-somebody" icon={Share2} title="Tell somebody about OpenScorer" titleLines={0} onPress={tellSomebody} />
        <Row icon={Mail} title="Contact and complaints" note={`Grievance Officer: ${OFFICER}, ${SUPPORT_EMAIL}`} noteLines={0} onPress={() => go("/contact")} />
      </List>
    </ScrollView>
  );
}
