import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Our own names (globals.css), so the last of two wins as with any other. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ["panel"],
      shadow: ["soft", "float", "primary"],
      text: ["axis"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Derives a short display code from a team name: first three alphanumeric
 * characters, uppercased ("Riverside Warriors" -> "RIV").
 */
export function deriveShortName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9]/g, "");
  return cleaned.slice(0, 3).toUpperCase();
}

/**
 * A short name for a new team that none of `taken` has: "Unity Kumar 11"
 * beside a team already called UNI is UK11, "GST B" beside GST is GSTB.
 * On a scoreboard two teams of one code cannot be told apart.
 */
export function distinctShortName(
  name: string,
  taken: readonly (string | null | undefined)[],
): string {
  const used = new Set(taken.map((t) => t?.trim().toUpperCase()));
  const plain = deriveShortName(name);
  if (!used.has(plain)) return plain;
  const words = name
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, "").toUpperCase())
    .filter(Boolean);
  // "11" stays whole; a word gives its first letter.
  const mark = (word: string) => (/^\d+$/.test(word) ? word : word.slice(0, 1));
  const [first = "", ...rest] = words;
  const others = rest.map(mark).join("");
  const letters = words.join("");
  const tries = [
    ...(rest.length > 0
      ? [
          first.length <= 3 ? first + others : mark(first) + others,
          first.slice(0, 2) + others,
          mark(first) + others,
        ]
      : []),
    letters.slice(0, 4),
    letters.slice(0, 5),
    ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${plain}${n}`),
  ].map((t) => t.slice(0, 5));
  return tries.find((t) => t.length > 1 && !used.has(t)) ?? plain;
}

/** "Rahul Sharma" → "RS" (two letters), "Rahul" → "RA" or "R": a name's initials. */
export function initialsOf(name: string, letters: 1 | 2): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (letters === 1 || words.length === 1) {
    return (words[0] ?? "?").slice(0, letters).toUpperCase();
  }
  return `${words[0]?.[0] ?? ""}${words.at(-1)?.[0] ?? ""}`.toUpperCase();
}

/**
 * Whether a stored text holds `query`, in small letters or capitals. A value
 * that is not text, in one match of a list, is no match instead of an error.
 */
export function textHas(value: unknown, query: string): boolean {
  return typeof value === "string" && value.toLowerCase().includes(query.toLowerCase());
}
