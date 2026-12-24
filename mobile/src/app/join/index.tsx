import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { Search, UserRoundSearch } from "lucide-react-native";
import { unsaid, useKept } from "@/claims/kept";
import { MyClaimCard } from "@/claims/my-claim";
import { Candidates } from "@/claims/thats-me";
import { calledLikeMe, MINE_MS, useMyClaims } from "@/data/claims";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { useAuth } from "~/lib/auth";

/** Looking for oneself on purpose: whoever passed it by at first, or was added by name since. */
export default function PlayedBefore() {
  const { user, loading } = useAuth();
  if (user) return <Names uid={user.id} />;
  return (
    <Screen>
      {loading ? <Bone height={200} round={radius.lg} />
        : <Empty icon={UserRoundSearch} title="Have you played before?" note="Sign in, and look for your matches." action="Sign in" onAction={() => go("/sign-in?known=1")} />}
    </Screen>
  );
}

function Names({ uid }: { uid: string }) {
  // Always asked here: one may have said it on the website.
  const { mine, query: claims } = useMyClaims(useIsFocused(), true);
  const query = useQuery({ ...calledLikeMe(uid), staleTime: MINE_MS });
  const players = unsaid(useKept(uid).found, mine);
  const state = loadState(query);
  return (
    <Screen refresh={() => Promise.all([query.refetch(), claims.refetch()])}>
      <T v="title" accessibilityRole="header">Have you played before?</T>
      {mine.map((c) => <MyClaimCard key={c.id} claim={c} />)}
      {state === "loading" ? <Bone height={200} round={radius.lg} />
        : state === "failed" ? <CouldNotLoad what="the names" error={query.error} onRetry={() => void query.refetch()} />
        : players.length ? <Candidates players={players} />
        : <T c="muted">{`${mine.length ? "Nobody else" : "Nobody"} without an account is called like you.`}</T>}
      <List><Row testID="another-name" icon={Search} title="Look for another name" note="A nickname, or spelled another way" onPress={() => go("/players")} /></List>
      <T v="small" c="muted">Whoever runs your team can also send you your own link.</T>
    </Screen>
  );
}
