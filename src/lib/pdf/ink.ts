/**
 * The design system's light colours (`src/styles/globals.css`) as a PDF takes
 * them: paper is always light. `src/styles/colours.test.ts` holds them to it.
 */
export const INK = {
  card: "#ffffff",
  foreground: "#222222",
  muted: "#f5f5f5",
  mutedText: "#6b6b6b",
  border: "#e8e8e8",
  input: "#d1d1d1",
  soft: "#e3f4ec",
  link: "#007547",
  brand: "#00985f",
  live: "#dd3535",
  four: "#047756",
  six: "#6828d7",
  wicket: "#dd3535",
  extra: "#9b4808",
  series1: "#3e3bb7",
  series2: "#eb6834",
} as const;

export type Ink = (typeof INK)[keyof typeof INK];
