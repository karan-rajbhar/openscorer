import { useState } from "react";
import { cardDate, timeOfDay } from "~/lib/dates";
import { matchCount, pitchOf } from "~/lib/timetable";
import {
  dayInFront,
  daysToCome,
  inWords,
  laterMoves,
  type PlannedMatch,
} from "~/lib/timetable-moves";

/** By so many minutes. For another number there is none of its own: it is typed. */
export const OTHER = 0;
export const AMOUNTS = [
  ...[15, 30, 60].map((value) => ({ value, label: inWords(value) })),
  { value: OTHER, label: "Other" },
];
export const WAYS = [
  { value: "later", label: "Later" },
  { value: "earlier", label: "Earlier" },
] as const;

/**
 * A day that runs late, as it is asked: all that is left of the day that is
 * on, unless another day is chosen or a match to begin from. By how much is
 * not filled in.
 */
export function useLater(matches: readonly PlannedMatch[]) {
  const [asked, chooseDay] = useState<string | null>(null);
  const [way, setWay] = useState<(typeof WAYS)[number]["value"]>("later");
  const [amount, setAmount] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [from, startFrom] = useState<string | null>(null);

  const all = daysToCome(matches);
  const days = all.map((day) => cardDate(day[0]!.scheduled_at));
  const at = asked === null ? -1 : days.indexOf(asked);
  const which = at < 0 ? dayInFront(all) : at;
  const day = all[which] ?? [];
  const minutes = amount === OTHER ? Number(typed) : (amount ?? 0);
  const moves = laterMoves(
    day,
    way === "later" ? minutes : -minutes,
    day.find((m) => m.id === from),
  );
  const times = new Map(moves.map((m) => [m.id, timeOfDay(m.at)]));

  return {
    days,
    day: days[which] ?? "",
    chooseDay,
    way,
    setWay,
    amount,
    setAmount,
    typed,
    type: (text: string) => setTyped(text.replace(/\D/g, "")),
    startFrom,
    /** The day's matches, and what becomes of them. */
    rows: day.map((m) => {
      const is = timeOfDay(m.scheduled_at);
      const pitch = pitchOf(m.venue);
      const time = times.get(m.id);
      return {
        id: m.id,
        title: `${m.team1?.name ?? "Team 1"} v ${m.team2?.name ?? "Team 2"}`,
        note: `${minutes && time ? `${time}, was ${is}` : is}${pitch ? `, pitch ${pitch}` : ""}`,
        moves: time !== undefined,
      };
    }),
    moves,
    /** On the key; null while it is not said by how much. */
    label: minutes
      ? `Move ${matchCount(moves.length)} ${inWords(minutes)} ${way}`
      : null,
  };
}
