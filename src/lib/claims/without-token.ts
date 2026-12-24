/**
 * The address of a player's own link (`/join/<token>`) without its secret,
 * also inside another address or a longer text. Whoever has the secret can
 * be that player, so no report and no log gets it.
 */
export const withoutToken = (text: string): string =>
  text.replace(/(\/|%2F)join\1[^/?#&%\s"'\\]+/gi, "$1join$1…");
