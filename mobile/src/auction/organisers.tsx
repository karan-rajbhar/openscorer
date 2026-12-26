import { router } from "expo-router";
import { Lock } from "lucide-react-native";
import { useEffect, type ReactNode } from "react";
import { useKeptFresh } from "@/data/in-front";
import { LIVE_MS } from "@/data/matches";
import { useViewerQuery } from "@/data/tournament";
import { go } from "@/ui/go";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { CouldNotLoad, Empty } from "@/ui/states";
import { useAuth } from "~/lib/auth";
import { noteRunsTeam } from "~/lib/claims/on-device";
import { AuctionBones } from "./when-there";

/** A page of who runs the auction. Who is looking comes first: for nobody else does it follow the auction. */
export function Organisers({ id, children }: { id: string; children: () => ReactNode }) {
  const { user, loading } = useAuth();
  const viewer = useViewerQuery(id);
  const organiser = viewer.data?.organiser === true;
  // Somebody may say they are a player this auction made.
  useEffect(() => { if (user && organiser) noteRunsTeam(user.id); }, [user, organiser]);
  // Refused, they may be let in a minute later. Who runs it is not asked again: a weak signal must not take it from them.
  useKeptFresh(organiser ? [] : [[viewer, LIVE_MS]]);
  if (user && organiser) return children();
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
