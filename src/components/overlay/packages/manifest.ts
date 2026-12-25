/**
 * The looks of the graphics by theme id: names and descriptions only (pure,
 * so the server's overlay_state model can check ids without importing
 * components). The components live in `registry.tsx`.
 *
 * Few, and each as good as on television: every one of them draws all
 * elements (`types.ts`), keeps the sizes of `shared/layout.ts` and passes the
 * same extremes (`gallery-data.ts`).
 *
 * Adding a look: an entry here and one in `registry.tsx`, with the same id.
 * An id stays for good: streams keep it, and phones with an older app know
 * three of them (Gold, Electric and World Stage took over those of the looks
 * before them). Names describe the look: no league, competition or
 * broadcaster names, logos or marks.
 */

export interface PackageManifestEntry {
  id: string;
  label: string;
  description: string;
}

/** The looks of a match's stream, in the order they are offered. */
export const PACKAGE_MANIFEST: readonly PackageManifestEntry[] = [
  {
    id: "franchise-night",
    label: "Gold",
    description: "Midnight blue edged with gold, lit in the teams' colours.",
  },
  {
    id: "summer-bash",
    label: "Electric",
    description: "Glass and light, with the players' photos in the score bar.",
  },
  {
    id: "world-event",
    label: "World Stage",
    description: "White, with petals in bright colours that open for the big moments.",
  },
  {
    id: "clean-air",
    label: "Clean Air",
    description: "White plates and round crests. The clearest in bright sun.",
  },
];

/** What an auction's big screen is drawn in unless its link names a look: the app's navy. */
export const AUCTION_LOOK: PackageManifestEntry = {
  id: "standard",
  label: "Standard",
  description: "Navy with white figures.",
};

/** Whether `id` names a look of a match's stream. */
export function isPackageId(id: string): boolean {
  return PACKAGE_MANIFEST.some((p) => p.id === id);
}
