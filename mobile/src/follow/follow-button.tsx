import { Star } from "lucide-react-native";
import { toast } from "@/bridge/toast";
import { closeMatchSheet } from "@/matches/match-sheet-store";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Press } from "@/ui/press";
import { useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import type { FollowKind } from "~/lib/follows/store";
import { useFollow, useMyFollows } from "~/lib/follows/use-follows";
import type { Match } from "~/lib/match-types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { canFollowMatch, followSaid, signInToFollow, starLabel } from "./follow-words";

interface Followed {
  kind: FollowKind;
  id: string;
  /** "Riverside": for the message, and for who does not see the star. */
  name: string;
}

/**
 * Whether it is followed, and the way to change that. The star turns under the
 * finger, and back again if the server does not agree. Until we know what
 * somebody follows it is dim and cannot be tapped: an empty one would be a guess.
 */
function useStar({ kind, id, name }: Followed) {
  const { loading } = useAuth();
  const known = useMyFollows().data !== undefined;
  const { signedIn, following, pending, toggle } = useFollow(kind, id);
  const press = async () => {
    if (pending) return;
    if (!signedIn) {
      const { message, description } = signInToFollow(kind, name);
      toast.info(message, { description, action: { label: "Sign in", onClick: () => { closeMatchSheet(); go("/sign-in"); } } });
      return;
    }
    const { following: now, error } = await toggle().catch(() => ({ following, error: NETWORK_ERROR_MESSAGE }));
    const { message, description } = followSaid(kind, name, now);
    if (error) toast.error(error);
    else toast.success(message, { description });
  };
  return { on: pending ? !following : following, off: loading || (signedIn && !known), press: () => void press() };
}

function Icon({ on, size }: { on: boolean; size: number }) {
  const colors = useColors();
  return <Star size={size} color={on ? colors.brand : colors.foreground} fill={on ? colors.brand : "transparent"} />;
}

/** The star in the header of a team's, a player's, a match's or a tournament's page. */
export function FollowButton(of: Followed) {
  const { on, off, press } = useStar(of);
  return (
    <Press
      testID="follow"
      onPress={press}
      disabled={off}
      hitSlop={4}
      accessibilityLabel={starLabel(of.name, on)}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}
    >
      <Icon on={on} size={22} />
    </Press>
  );
}

/** The same below a match's menu, as long as there is something to follow. A list of its own: another would keep a line for it when it is not there. */
export function FollowRow({ match }: { match: Match }) {
  const { on, off, press } = useStar({ kind: "match", id: match.id, name: `${match.team1.name} v ${match.team2.name}` });
  if (!canFollowMatch(match.status, on)) return null;
  return (
    <List>
      <Row testID="match-follow" lead={<Icon on={on} size={21} />} title={on ? "Stop following" : "Follow this match"} disabled={off} onPress={press} end={<></>} />
    </List>
  );
}
