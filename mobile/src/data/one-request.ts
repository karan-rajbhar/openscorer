import { newActionId } from "~/lib/offline-queue";

/**
 * On a weak signal the answer gets lost and the person asks again. The server
 * makes one thing for one request id (`~/lib/made-once`), so the same id goes
 * along until there is an answer. No phone code: tested in `src/lib/app-sending`.
 */

/** For a form that makes one thing: it keeps its id, whatever is typed between two tries. */
export function oneRequest() {
  const unanswered = new Set<string>();
  return {
    id: newActionId(),
    /** No answer came. What it asked for may be there all the same. */
    lost: (words: string) => void unanswered.add(words),
    /** An earlier try said something else, and what is there may be that. */
    corrected: (words: string) => [...unanswered].some((said) => said !== words),
  };
}

/** For a sheet that makes one thing after the other: an id for each, until it is made. */
export function requestIds() {
  const ids = new Map<string, string>();
  return {
    of(what: string): string {
      const id = ids.get(what) ?? newActionId();
      ids.set(what, id);
      return id;
    },
    done: (what: string) => void ids.delete(what),
  };
}
