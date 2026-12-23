import { Ellipsis } from "lucide-react-native";
import { View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { IconButton } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import type { MemberRow } from "~/app/clubs/[id]/club-view";
import type { ClubViewerInfo } from "~/app/clubs/club-viewer";
import { useAuth } from "~/lib/auth";
import { memberActs, roleWord } from "./club";

const nameOf = (m: MemberRow) => m.user?.full_name ?? "Member";

interface MemberRowsProps {
  members: readonly MemberRow[];
  viewer: ClubViewerInfo | null;
  /** What can be done about one of them. */
  onMore: (member: MemberRow) => void;
  /** Before their page opens: the sheet these are in closes. */
  onLeave?: () => void;
}

/** People of a club: a tap leads to their page, "⋯" beside it to what may be done. */
export function MemberRows({ members, viewer, onMore, onLeave }: MemberRowsProps) {
  const me = useAuth().user?.id;
  return (
    <List>
      {members.map((m) => {
        const role = roleWord(m.role);
        const { user } = m;
        return (
          <View key={m.id} style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Row
                title={nameOf(m)}
                note={user && user.id === me ? "You" : null}
                lead={<Avatar name={nameOf(m)} url={user?.avatar_url} size={36} />}
                end={role ? <Chip tone="soft" label={role} /> : <View />}
                onPress={user ? () => { onLeave?.(); go(`/players/${user.id}`); } : undefined}
              />
            </View>
            {memberActs(viewer, m, me).length ? <View style={{ paddingRight: 6 }}><IconButton icon={Ellipsis} label={`More for ${nameOf(m)}`} onPress={() => onMore(m)} /></View> : null}
          </View>
        );
      })}
    </List>
  );
}
