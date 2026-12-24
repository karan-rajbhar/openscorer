import { useLocalSearchParams } from "expo-router";
import { CircleAlert } from "lucide-react-native";
import { Remote } from "@/streams/remote";
import { Detail } from "@/ui/detail";
import { useLiveState } from "~/lib/hooks/useLiveState";
import { useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";

/** The graphics of a match's stream, run by hand from the ground. */
export default function GraphicsPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const live = useLiveState(id);
  // Once it is played the live score has all that changes here: the match is not read again after every ball.
  const query = useMatchDetailQuery(id, { refetchOnChange: live.state?.status !== "live" });
  return <Detail<Match> whole query={query} what="match" icon={CircleAlert}>{(match) => <Remote match={match} live={live} />}</Detail>;
}
