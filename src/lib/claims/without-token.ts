/**
 * An address without what is nobody else's business, also inside another
 * address or a longer text; no report and no log gets either:
 * - the secret of a player's own link (`/join/<token>`): whoever has it can be
 *   that player;
 * - the email an invitation was sent to (`?invite=<email>`, `~/lib/invited`).
 */
export const withoutToken = (text: string): string =>
  text
    .replace(/(\/|%2F)join\1[^/?#&%\s"'\\]+/gi, "$1join$1…")
    .replace(/((?:[?&]|%3F|%26)invite(?:=|%3D))(?:(?!%26|%23)[^&#\s"'\\])+/gi, "$1…");
