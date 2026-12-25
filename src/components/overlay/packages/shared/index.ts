/**
 * Shared, look-free pieces for broadcast packages (`packages/shared/`):
 *
 * - `layout`: the 1920x1080 canvas, its margins, where the score bar and the
 *   lower thirds stand, and the sizes every look keeps to (`TYPE`).
 * - `facts`: what a match's graphics say, whatever they look like (phases,
 *   sides, codes, innings' names, the toss, extras ...).
 * - `bar`: the score bar without its look: what it says at every moment, the
 *   balls of the over, the running text.
 * - `info`: the strip under the score: what stays and what takes turns.
 * - `marks`: both sides and the people as a look's parts take them, and what
 *   a side made ("138-5" on the picture, as on television).
 * - `innings`: who batted and how they were out, who is still to come, who
 *   did most.
 * - `moment`: what an event card says (SIX, WICKET ...): whose moment it is,
 *   their figures, how they were out.
 * - `fit`: one line as large as its place allows; a long name makes way for a
 *   shorter one.
 * - `derive`: figures from the element props (the chase, balls, projections,
 *   partnership, this over's balls, batter / bowler figures, short names...).
 * - `use-crease`: the two batters, each in a row of their own.
 * - `charts` / `use-chart-data`: per-over runs, the worm, phase rates and
 *   wagon-wheel shots (series and geometry; each package draws its own).
 * - `occasion`: what the opener tells: which match, where, when, the toss.
 * - `colour`: what both sides go by, told apart whatever they chose, and a
 *   colour lighter, darker and mixed (OKLCH).
 * - `slots`: crest and photo slots that fall back to initials.
 * - `fonts`: `PackageFonts` from next/font results.
 *
 * Everything that makes a package look like itself stays in the package.
 */

export * from "./bar";
export * from "./charts";
export * from "./colour";
export * from "./derive";
export * from "./facts";
export * from "./fit";
export * from "./fonts";
export * from "./info";
export * from "./innings";
export * from "./layout";
export * from "./marks";
export * from "./moment";
export * from "./occasion";
export * from "./slots";
export * from "./use-chart-data";
export * from "./use-crease";
