import "server-only";
import { adminDataSource } from "~/lib/admin-data-source";
import { afterResponse } from "~/lib/after-response";
import { blockersOf } from "~/lib/blocks/store";
import type { DataSource } from "~/lib/firebase/datasource";
import { notifySquadChanged } from "~/lib/firebase/live-sync";
import type { ClaimOutcome } from "~/lib/firebase/rpc/claims";
import type { ServerClient } from "~/lib/firebase/server-client";
import { notifyUsers, topicOf } from "~/lib/push/notify";
import { vapidKeysFromEnv, type VapidKeys } from "~/lib/push/web-push";
import { answerPath, claimLine, isItThem, playerLine } from "./words";

/**
 * What follows "This is me" once the answer is out: a word to whoever it
 * concerns and is not looking, and the teams' scorers get the squad as it is
 * now. No page is revalidated: all that show a player are made for each visit,
 * and whoever has just become somebody would see the page they are leaving say
 * "not found".
 */

/** `by`: who did it; null: nobody, a match had ended. */
export function followUp(db: ServerClient, outcome: ClaimOutcome, by: string | null): void {
  const { to, teams, ask, finished } = outcome;
  if (finished) {
    afterResponse("Telling the scorers of a new squad", () =>
      Promise.all(teams.map((teamId) => notifySquadChanged(db, { teamId }))),
    );
  }
  const keys = vapidKeysFromEnv();
  if (keys && (ask.length || (finished && by !== to))) {
    afterResponse("Telling people of a claim", () => tell(adminDataSource(), outcome, keys));
  }
}

async function tell(ds: DataSource, { claim, to, ask }: ClaimOutcome, keys: VapidKeys) {
  const { id, player } = claim;
  const tag = `player-${id}`;
  if (!ask.length) {
    const message = { title: "Your matches are here", body: claimLine(claim), url: `/players/${to}`, tag };
    return notifyUsers(ds, [to], message, topicOf("p", id), { keys });
  }
  const who = String((await ds.getById("users", to))?.full_name ?? "Someone");
  const title = isItThem(who, player);
  // Whoever blocked them is told nothing, like whoever was told already.
  const told = await blockersOf(ds, to);
  for (const { team, people } of ask) {
    // Each is led to a team of their own. Who runs two of them says yes for both at once.
    const theirs = people.map((p) => p.id).filter((uid) => !told.has(uid));
    for (const uid of theirs) told.add(uid);
    const line = playerLine({ ...player, teams: [team], moreTeams: 0 });
    const message = { title, body: `${line}. Tap to say yes or no.`, url: answerPath(team), tag };
    await notifyUsers(ds, theirs, message, topicOf("p", id), { keys });
  }
}

/**
 * A match has ended or was deleted: who waited for that gets their player.
 * After the response, as the scorer is not to wait for it. An instance that
 * is stopped before it is through leaves every match whole, and the app of
 * either side takes it on.
 */
export function claimsAfterMatch(db: ServerClient, matchId: string): void {
  afterResponse("Moving players after a match", async () => {
    const { data, error } = await db.rpc<ClaimOutcome[]>("claims_after_match", { p_match_id: matchId });
    if (error) throw new Error(error.message);
    for (const outcome of data ?? []) followUp(db, outcome, null);
  });
}
