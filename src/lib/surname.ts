import { FORMER_PLAYER } from "./former-player";

/** Two letters together: a name. "2" or "K" only tells two players apart. */
const isName = (word: string) => /[\p{L}\p{M}]{2}/u.test(word);

/**
 * "Mehta" from "Arjun Mehta", where there is no room for more. A name kept
 * apart by a number or a letter keeps it: "Yogesh 2" is not "2".
 */
export function surnameOf(name: string | null | undefined): string {
  // Nobody's name: there is no surname in it.
  if (name === FORMER_PLAYER) return name;
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const last = words.map(isName).lastIndexOf(true);
  return words.slice(Math.max(0, last)).join(" ");
}

/** "A Mehta" from "Arjun Mehta"; "Yogesh 2" as it is. */
export function initialAndSurname(name: string | null | undefined): string {
  const full = (name ?? "").trim().split(/\s+/).join(" ");
  const surname = surnameOf(full);
  return surname === full ? full : `${full.charAt(0)} ${surname}`;
}
