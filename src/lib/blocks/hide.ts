/**
 * What the lists and searches of the site and the app leave out for somebody
 * who blocked people: those people, and what they made. Scorecards, squads,
 * tables and the pages themselves stay whole. For who blocked nobody the rows
 * come back as they are.
 */

/** Players without those who are blocked. */
export const withoutThem = <T extends { id: string }>(people: T[], blocked: ReadonlySet<string>): T[] =>
  blocked.size ? people.filter((p) => !blocked.has(p.id)) : people;

interface Made {
  created_by?: string | null;
  /** A club is its owner's. */
  owner_id?: string | null;
}

/** Teams, clubs, tournaments and matches without what they made. `keep`: one's own, whoever made it. */
export const withoutTheirs = <T extends Made>(things: T[], blocked: ReadonlySet<string>, keep: (thing: T) => boolean = () => false): T[] =>
  blocked.size ? things.filter((t) => keep(t) || !blocked.has(t.created_by ?? t.owner_id ?? "")) : things;
