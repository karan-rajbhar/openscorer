import { useState } from "react";
import {
  dayInFront,
  daysToCome,
  timesOf,
  type PlannedMatch,
} from "~/lib/timetable-moves";

const ALL_DAYS = "All days";
/** So many days are told at once; of more only the next, unless they are asked for. */
const AT_ONCE = 3;

/** The times that are sent to the group: from the day that is on or comes next. */
export function useTimesToSend<M extends PlannedMatch>(matches: readonly M[]) {
  const [asked, chooseDay] = useState<string | null>(null);
  const all = daysToCome(matches);
  const times = timesOf(all.slice(dayInFront(all)));
  const names = times.days.map(({ day }) => day);
  // Of one day there is nothing to choose.
  const days = names.length > 1 ? [ALL_DAYS, ...names] : [];
  const usual = names.length > AT_ONCE ? names[0]! : ALL_DAYS;
  const day = asked !== null && days.includes(asked) ? asked : usual;
  return {
    days,
    day,
    chooseDay,
    times: {
      ...times,
      days: times.days.filter((d) => day === ALL_DAYS || d.day === day),
    },
  };
}
