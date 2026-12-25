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
 * Names describe the look ("Night stadium", "Bold stripes"): no league,
 * competition or broadcaster names, logos or marks.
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
    label: "Franchise night",
    description: "Dark glass lit in the teams' colours, with gold. By day and by night.",
  },
  {
    id: "world-event",
    label: "World event",
    description: "White and deep blue, the clearest in bright sun.",
  },
  {
    id: "summer-bash",
    label: "Summer bash",
    description: "Loud and neon, for short matches under lights.",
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
