import { router, useNavigation } from "expo-router";
import { Gavel } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useViewerQuery } from "@/data/tournament";
import { useSend } from "@/tournaments/send";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { radius } from "@/ui/theme";
import { setUpAuction } from "~/app/tournaments/auction-actions";
import { useAuth } from "~/lib/auth";
import { toTournament } from "./entry";
import { useLiveAuction, type LiveAuction } from "./use-live-auction";

interface WhenThereOf {
  id: string;
  /** It is the auctioneer's page. */
  runs?: boolean;
  children: (now: LiveAuction) => ReactNode;
}

/** An auction's page, once the auction is there; before that, and without one, what there is to say. */
export function WhenThere(of: WhenThereOf) {
  const [tries, setTries] = useState(0);
  // Another try begins with nothing known, as the first did: it is seen to load.
  return <Try key={`${of.id} ${tries}`} {...of} again={() => setTries(tries + 1)} />;
}

function Try({ id, runs, children, again }: WhenThereOf & { again: () => void }) {
  const now = useLiveAuction(id, { runs });
  if (now.there === "here") return children(now);
  return (
    <Screen>
      {now.there === "loading" ? <AuctionBones />
        : now.there === "missing" ? <NoAuction id={id} runs={runs} />
        : <CouldNotLoad what="the auction" error={new Error("offline")} onRetry={again} />}
    </Screen>
  );
}

/** A link can come before there is an auction. Whoever runs the tournament holds one from here too, as from the tournament's own page. */
function NoAuction({ id, runs }: Pick<WhenThereOf, "id" | "runs">) {
  const { user, loading } = useAuth();
  const viewer = useViewerQuery(id);
  const { send, busy } = useSend();
  const navigation = useNavigation();
  // The auctioneer's page shows the new one by itself. Any other makes way for that one, which says what comes next.
  const hold = () => void send("auction", () => setUpAuction(id), () => { if (!runs && navigation.isFocused()) router.replace(`/tournaments/${id}/auction/run`); });
  // Busy, one comes or goes: a key would do nothing.
  if (loading || (user && loadState(viewer) === "loading") || busy !== null) return <AuctionBones />;
  const organiser = viewer.data?.organiser;
  return (
    <Empty
      icon={Gavel} title="This tournament has no player auction" note={organiser ? "Teams bid for players from a purse." : undefined}
      action={organiser ? "Hold an auction" : "See the tournament"} onAction={organiser ? hold : () => toTournament(id)}
    />
  );
}

export const AuctionBones = () => <><Bone height={24} width="55%" /><Bone height={190} round={radius.lg} /><Bone height={72} round={radius.lg} /><Bone height={260} round={radius.lg} /></>;
