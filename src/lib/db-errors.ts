/**
 * A database that did not answer, told apart from an answer. Such a failure
 * says nothing about what was asked (whether someone may score, whether a
 * ball is allowed): the same thing sent again later may work, so nothing
 * may take it for a "no" or give up on it.
 */

/** The error of a check whose read failed (see `answerOf`). */
export const DATABASE_UNAVAILABLE = "database_unavailable";

/**
 * Firestore's statuses for it, as its client words them ("14 UNAVAILABLE:
 * ..."). 7 is the server's own rights to the database, never a person's.
 */
const STATUS =
  /\b(?:1 CANCELLED|2 UNKNOWN|4 DEADLINE_EXCEEDED|7 PERMISSION_DENIED|8 RESOURCE_EXHAUSTED|10 ABORTED|13 INTERNAL|14 UNAVAILABLE|16 UNAUTHENTICATED)\b/;

/** And the connection's, from Node.js and Google's client. */
const CONNECTION =
  /\b(?:ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|ENETUNREACH)\b|socket hang up|fetch failed|network timeout|Total timeout of API/i;

/**
 * A transaction that took too long. Its status (3 INVALID_ARGUMENT) is also
 * that of a request that can never work, so it is told by its words.
 */
const EXPIRED = /transaction has expired/i;

/** Whether an error's message is a database that did not answer. */
export function isDatabaseFailure(message: string): boolean {
  return (
    message.includes(DATABASE_UNAVAILABLE) ||
    STATUS.test(message) ||
    EXPIRED.test(message) ||
    CONNECTION.test(message)
  );
}
