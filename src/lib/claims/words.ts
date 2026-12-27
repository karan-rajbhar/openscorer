import type { ClaimState, ClaimToAnswer, MyClaim, NamedPlayer, NamedTeam } from "./types";

/** "This is me" in words, the same on the website and in the app. */

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "a, b and c". */
export const listed = (parts: readonly string[]): string =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

/** More than two are not all named: "Lakeside Juniors and 3 more". */
export const inShort = (names: readonly string[]): string =>
  listed(names.length > 2 ? [names[0]!, `${names.length - 1} more`] : names);

/** What they have done, without what is nought: "12 matches", "154 runs", "6 wickets". */
const done = ({ matches, runs, wickets }: NamedPlayer): string[] => [
  count(matches, "match", "matches"),
  ...(runs ? [count(runs, "run")] : []),
  ...(wickets ? [count(wickets, "wicket")] : []),
];

/** One match and nothing else "is" theirs; all else "are". */
const several = (p: NamedPlayer) => p.matches > 1 || done(p).length > 1;

/** Under a name: "Lakeside Juniors and 1 more · 12 matches, 154 runs". */
export const playerLine = (p: NamedPlayer): string => {
  const team = p.teams[0]?.name;
  const more = p.teams.length - 1 + p.moreTeams;
  return [
    team && (more > 0 ? `${team} and ${more} more` : team),
    p.matches ? done(p).join(", ") : "No matches yet",
  ].filter(Boolean).join(" · ");
};

/** What "That's me" does. */
export const becomesYours = (p: NamedPlayer): string =>
  p.matches
    ? `${listed(done(p))} ${several(p) ? "become" : "becomes"} yours, and so does the place in the squad.`
    : "The place in the squad becomes yours.";

/** Whoever gets a player who runs a team runs it too: for the one who gives them away. Null: they run none. */
export const runsToo = ({ leads = [] }: NamedPlayer, who: string): string | null =>
  leads.length ? `${who} will run ${inShort(leads)} too.` : null;

/** The same for whoever has to say yes: "12 matches and 154 runs of edvin become Edvin Norling's." */
export const becomesTheirs = (p: NamedPlayer, who: string): string =>
  [
    `${p.matches ? listed(done(p)) : "The place in the squad"} of ${p.name} ${several(p) ? "become" : "becomes"} ${who}'s.`,
    runsToo(p, who),
    "This cannot be undone.",
  ].filter(Boolean).join(" ");

/** What whoever runs the team is asked. */
export const isItThem = (who: string, p: NamedPlayer): string => `Is ${who} your ${p.name}?`;

/** Under that, when a link made after a no asks once more. Null: nobody said no. */
export const saidNoLine = ({ saidNo }: ClaimToAnswer): string | null =>
  saidNo ? `${saidNo.by ?? "You"} said no before.` : null;

/** Both played in it, so they cannot be one person. */
export const playedTogether = (name: string, together: number): string =>
  `You and ${name} both played in ${together === 1 ? "one match" : `${together} matches`}, so that is someone else.`;

/** Nothing moves while a team of theirs plays, whether they are in that match or not. */
const playing = (p: NamedPlayer): string =>
  p.teams.length === 1 && !p.moreTeams ? `${p.teams[0]!.name} is playing now.` : `A team ${p.name} plays for is playing now.`;

const namesOf = (teams: readonly NamedTeam[]): string => inShort(teams.map((t) => t.name));

/**
 * Who still has to say yes: "Ravi or Asha for Lakeside Juniors and 3 more".
 * One answers for every team they run, so as few as can do it, each once.
 */
export const waitingLine = ({ waitingFor }: MyClaim): string => {
  const parts: string[] = [];
  for (let left = waitingFor; left.length; ) {
    const runBy = (name: string) => left.filter((w) => w.people.includes(name));
    // The captain comes first, among those who run as many.
    const [first, ...others] = [...new Set(left.flatMap((w) => w.people))].sort((a, b) => runBy(b).length - runBy(a).length);
    const theirs = first === undefined ? left.slice(0, 1) : runBy(first);
    const second = others.find((name) => theirs.every((w) => w.people.includes(name)));
    const who = [first, second].filter((name) => name !== undefined).join(" or ");
    parts.push(`${who ? `${who} for` : "someone who runs"} ${namesOf(theirs.map((w) => w.team))}`);
    left = left.filter((w) => !theirs.includes(w));
  }
  return listed(parts);
};

/** How it stands, for the one who said "That's me". */
export const claimLine = (claim: MyClaim): string => {
  const { player: p } = claim;
  switch (claim.state) {
    case "asked":
      return `Waiting for ${waitingLine(claim) || "whoever runs the team"} to say yes.`;
    case "waits":
      return `${playing(p)} It all becomes yours once that match is over.`;
    case "moving":
      return `${claim.moved} of ${count(p.matches, "match", "matches")} are yours so far.`;
    case "done":
      return p.matches
        ? `${listed(done(p))} ${several(p) ? "are" : "is"} yours now.`
        : "The place in the squad is yours now.";
    case "refused":
      return `They say ${p.name} is someone else.`;
  }
};

/** What came of an answer, for whoever gave it. */
export const answeredLine = ({ who, player: p }: ClaimToAnswer, state: ClaimState): string => {
  switch (state) {
    case "asked":
      return `You said yes. ${p.name} is in other teams too, and they have to say yes as well.`;
    case "waits":
      return `${playing(p)} It all goes to ${who.name} once that match is over.`;
    case "moving":
      return `The matches of ${p.name} are going to ${who.name}.`;
    case "done":
      return `${p.name} is ${who.name} now.`;
    case "refused":
      return `You said ${p.name} is someone else.`;
  }
};

type Side = Pick<NamedTeam, "id" | "cup">;

/** The page of a team a player is from, or of the tournament that made them. */
export const sidePath = ({ id, cup }: Side): string => `/${cup ? "tournaments" : "teams"}/${id}`;

/**
 * The squad page where a team's yes is given; it says so too to who has to
 * sign in first. A tournament's organisers are asked at Home.
 */
export const answerPath = (side: Side): string => (side.cup ? "/" : `${sidePath(side)}?tab=squad&yes=1`);

/** From the player to whoever has to say yes: a link for each different group of people, to a page where they are asked. */
export const reminderText = ({ player: p, waitingFor }: MyClaim, site: string): string => {
  const groups = new Map<string, NamedTeam[]>();
  for (const { team, people } of waitingFor) {
    // Where there is nobody to name, it need not be the same person.
    const who = [...people].sort().join() || team.id;
    groups.set(who, [...(groups.get(who) ?? []), team]);
  }
  const asked = groups.size ? [...groups.values()] : p.teams.slice(0, 1).map((team) => [team]);
  const links = asked.map((teams) => `\n${asked.length > 1 ? `${namesOf(teams)}: ` : ""}${site}${answerPath(teams[0]!)}`);
  return `I am ${p.name}${asked.length ? ` in ${namesOf(asked.flat())}` : ""} on OpenScorer. Please say yes, so that my matches count for me.${links.join("")}`;
};

/** With a player's own link. */
export const linkText = (p: NamedPlayer, url: string): string => {
  const team = p.teams[0]?.name;
  return `${p.name}, ${p.matches ? `your ${listed(done(p))}` : "your place"}${team ? ` ${p.matches ? "for" : "in"} ${team}` : ""} ${several(p) ? "are" : "is"} on OpenScorer. Open this and sign in with Google, and ${several(p) ? "they are" : "it is"} yours:\n${url}`;
};

/** Which squad page asks "Which one are you?". */
export const whichPath = (team: Pick<NamedTeam, "id">): string => `/teams/${team.id}?tab=squad&me=1`;
/** `me` there once they said "None of these": it says what they can do then. */
export const NOT_IN_IT = "none";

/** What somebody can do whose name is not in the squad: added anew by name they would be there twice one day. */
export const addMeLine = (team: NamedTeam, name: string): string =>
  `Ask whoever runs ${team.name} to add you. They find you as ${name}.`;

export const addMeText = (team: NamedTeam, name: string, site: string): string =>
  `Please add me to ${team.name} on OpenScorer. You find me there as ${name}.\n${site}/teams/${team.id}?tab=squad`;

/** For the team's own group. */
export const groupText = (team: NamedTeam, site: string): string =>
  `${team.name} is on OpenScorer. Open the squad, tap your name and sign in: your matches, runs and wickets are yours from then on.\n${site}${whichPath(team)}`;
