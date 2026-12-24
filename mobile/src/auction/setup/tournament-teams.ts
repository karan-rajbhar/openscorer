import { useTournamentPage } from "@/data/tournament";
import { teamsIn } from "../../tournaments/page";
import type { LiveAuction } from "../use-live-auction";
import { useWhen } from "../use-when";
import { leftOutSaid } from "./teams-words";

/**
 * The tournament's teams (`there`) beside those of its auction. What was read
 * of the tournament may be older than the auction: for a team it does not know
 * it is read once more, and only once that is done (`looked`) has that one left
 * it. Until then nothing is said of who does not take part (`leftOut`) either.
 */
export function useTournamentTeams({ id, auction: { teams }, status }: LiveAuction) {
  const page = useTournamentPage(id);
  const setup = status === "setup";
  const there = page.data ? teamsIn(page.data.entries) : null;
  const strange = setup && there ? teams.map((team) => team.id).filter((team) => !there.some((e) => e.team_id === team)).join() : "";
  useWhen(strange, () => void page.refetch());
  const looked = strange !== "" && page.isSuccess && page.isFetchedAfterMount && !page.isFetching;
  const leftOut = setup && there && (!strange || looked) ? leftOutSaid(there.filter((e) => !teams.some((team) => team.id === e.team_id)).map((e) => e.team?.name ?? "A team")) : null;
  return { page, there, looked, leftOut };
}
