import {
  addExistingPlayersQuick,
  createPlayerQuick,
  createPlayersQuick,
} from "~/app/teams/actions";
import type { Into } from "./pasted";
import { ofTeam } from "./pasted-text";

/**
 * A list of names into a team's squad. `joined` is told who is in it with
 * each answer: a new match counts them, and the device remembers them.
 */
export function intoTeam(
  teamId: string,
  joined: (players: { id: string; name: string }[]) => void,
): Into {
  const areIn = (added: { user_id: string; full_name: string }[]) =>
    joined(added.map((p) => ({ id: p.user_id, name: p.full_name })));
  const no = (error: string | null) =>
    ({ data: null, error: error ?? "They were not added. Try again" }) as const;
  return {
    id: ofTeam(teamId),
    place: "the team",
    known: async (ids) => {
      const { data, error } = await addExistingPlayersQuick(teamId, ids);
      if (!data) return no(error);
      areIn(data.added);
      const skipped = data.refused.map((r) => ({
        id: r.user_id,
        reason: r.reason,
      }));
      return { data: { skipped }, error: null };
    },
    atOnce: 30,
    fresh: async (names, requestId) => {
      const { data, error } = await createPlayersQuick(
        teamId,
        names,
        requestId,
      );
      if (!data) return no(error);
      areIn(data.added);
      return { data: { held: data.held }, error: null };
    },
    apart: async (name, requestId) => {
      const { data, error } = await createPlayerQuick(
        teamId,
        name,
        null,
        requestId,
      );
      if (!data) return no(error);
      areIn([data]);
      return { data, error: null };
    },
  };
}
