import type { SquadSync } from "~/lib/auction/store";

/**
 * What to say after squads are copied to the teams. `done` is absent when
 * the copy reached no team (an organiser with a say over none of them):
 * nothing was done, so nothing is said to have been.
 */
export function squadCopyMessages(sync: SquadSync): {
  done: string | null;
  skipped: string | null;
  missing: string | null;
} {
  const { added, removed, missing, skipped, covered } = sync;
  return {
    done:
      covered === 0
        ? null
        : added + removed === 0
          ? "The squads already match"
          : `${added} added to squads${removed ? `, ${removed} moved out` : ""}`,
    skipped:
      skipped.length === 0
        ? null
        : `Not copied: ${skipped.map((team) => team.name).join(", ")}. Whoever runs ${skipped.length === 1 ? "that team" : "those teams"} can copy its squad from this tab`,
    missing:
      missing.length === 0
        ? null
        : `Not copied, their profile is gone: ${missing.join(", ")}`,
  };
}
