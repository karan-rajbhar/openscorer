import { useState } from "react";
import type { When } from "~/lib/timetable-page";

/**
 * When matches are played, as it is asked: what is filled in, also when that
 * changes (another number of groups), until something else is chosen.
 */
export function useWhen(filledIn: When) {
  const [chosen, setChosen] = useState<Partial<When>>({});
  return {
    when: { ...filledIn, ...chosen },
    choose: (part: Partial<When>) =>
      setChosen((before) => ({ ...before, ...part })),
    startOver: () => setChosen({}),
  };
}
