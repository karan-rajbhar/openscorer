import { router, useLocalSearchParams } from "expo-router";
import { Lock } from "lucide-react-native";
import { Run } from "@/auction/run";
import { AuctionBones, WhenThere } from "@/auction/when-there";
import { useKeptFresh } from "@/data/in-front";
import { LIVE_MS } from "@/data/matches";
import { useViewerQuery } from "@/data/tournament";
import { go } from "@/ui/go";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { CouldNotLoad, Empty } from "@/ui/states";
import { useAuth } from "~/lib/auth";

/** The auctioneer's. Who is looking comes first: for nobody else does it follow the auction. */
export default function RunPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading } = useAuth();
  const viewer = useViewerQuery(id);
  const organiser = viewer.data?.organiser === true;
  // Refused, they may be let in a minute later. Who runs it is not asked again: a weak signal must not take it from them.
  useKeptFresh(organiser ? [] : [[viewer, LIVE_MS]]);
  // Started over, it is another auction: a tap still on its way was about the last one, and would hold up all others.
  if (user && organiser) return <WhenThere id={id} runs>{(now) => <Run key={now.auction.run} now={now} />}</WhenThere>;
  const state = loadState(viewer);
  return (
    <Screen>
      {loading ? <AuctionBones />
        : !user ? <Empty icon={Lock} title="Sign in to run it" action="Sign in" onAction={() => go("/sign-in")} />
        : state === "loading" ? <AuctionBones />
        : state === "failed" ? <CouldNotLoad what="the auction" error={viewer.error} onRetry={() => void viewer.refetch()} />
        : <Empty icon={Lock} title="Only the organisers run it" action="Watch the auction" onAction={() => router.replace(`/tournaments/${id}/auction`)} />}
    </Screen>
  );
}
