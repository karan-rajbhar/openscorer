import { initialsOf } from "~/lib/utils";

/**
 * What stands in the mark of a team or club without a logo: its code if that
 * has two letters, else the first ones of its name. Longer codes begin alike
 * when the names do: DAY and DAYS.
 */
export function crestLetters(name: string, short?: string | null): string {
  const code = short?.trim();
  if (code && code.length <= 2) return code.toUpperCase();
  const plain = name.replace(/[^\p{L}\p{M}\p{N}\s]/gu, "");
  return initialsOf(plain.trim() ? plain : name, 2);
}
