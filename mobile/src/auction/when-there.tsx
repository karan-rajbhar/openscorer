import { Gavel } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Screen } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { radius } from "@/ui/theme";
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
        : now.there === "missing" ? <Empty icon={Gavel} title="This tournament has no player auction" action="See the tournament" onAction={() => toTournament(id)} />
        : <CouldNotLoad what="the auction" error={new Error("offline")} onRetry={again} />}
    </Screen>
  );
}

export const AuctionBones = () => <><Bone height={24} width="55%" /><Bone height={190} round={radius.lg} /><Bone height={72} round={radius.lg} /><Bone height={260} round={radius.lg} /></>;
