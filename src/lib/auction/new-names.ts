import { similarNamePlayer } from "~/lib/player-search";
import { withoutContact } from "./names";

/**
 * New players from a pasted list, as the server takes them: into an auction
 * (`createPoolPlayers`) or a team (`createTeamPlayers`).
 */

/** As long as a new player's name can be. */
export const MAX_PLAYER_NAME = 60;
/** From one list at a time. */
export const MAX_NEW_AT_ONCE = 50;
/** Names looked up on OpenScorer at the same moment. */
const LOOK_UPS_AT_ONCE = 5;

/** The names that were sent, as they are kept. What is no name is left out. */
export const namesSent = (list: unknown): string[] =>
  (Array.isArray(list) ? list : [])
    .filter((name) => typeof name === "string")
    .map((name) =>
      withoutContact(
        name.replace(/\s+/g, " ").trim().slice(0, MAX_PLAYER_NAME),
      ),
    )
    .filter((name) => name.length >= 2);

/** Names not added, each with why: who pasted the list decides those singly. */
export type HeldNames = Array<{ name: string; reason: string }>;

/**
 * Which of `names` nobody could be mistaken for (`fresh`). A list is the one
 * place a name is not looked at by a person first, so one that is, or sounds
 * like, somebody who is `there`, earlier in the list or on OpenScorer
 * (`similarTo`, which answers that person's name) is `held` back.
 * `similarTo` must throw when it could not look: that is never "nobody".
 */
export async function sortNewNames(
  names: readonly string[],
  there: readonly { id: string; name: string }[],
  place: "the pool" | "the team",
  similarTo: (name: string) => Promise<string | null>,
): Promise<{ fresh: string[]; held: HeldNames }> {
  // First what needs no look-up: someone who is there, or earlier in the list.
  const reasons = new Map<string, string>();
  const candidates: Array<{ id: string; name: string }> = [];
  for (const name of names) {
    const here = similarNamePlayer(name, there);
    const earlier = here ? null : similarNamePlayer(name, candidates);
    if (here) {
      reasons.set(name, `${here.name} is already in ${place}`);
    } else if (earlier) {
      reasons.set(name, `Sounds like ${earlier.name}, earlier in the list`);
    } else {
      candidates.push({ id: name, name });
    }
  }
  // Then everyone else is looked up on OpenScorer, a few at a time.
  for (let i = 0; i < candidates.length; i += LOOK_UPS_AT_ONCE) {
    await Promise.all(
      candidates.slice(i, i + LOOK_UPS_AT_ONCE).map(async ({ name }) => {
        const twin = await similarTo(name);
        if (twin) {
          reasons.set(
            name,
            `${twin} is already on OpenScorer: add them by search, or this name on its own if it is someone else`,
          );
        }
      }),
    );
  }
  return {
    fresh: candidates.map(({ name }) => name).filter((name) => !reasons.has(name)),
    held: names.flatMap((name) => {
      const reason = reasons.get(name);
      return reason ? [{ name, reason }] : [];
    }),
  };
}
