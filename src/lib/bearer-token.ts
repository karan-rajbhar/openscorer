/**
 * The Firebase ID token a phone app sends with each request
 * (`Authorization: Bearer ...`). Browsers use the session cookie instead and
 * never send this header, so a request that has it was not sent by another
 * site on somebody's behalf: the same-origin check is for cookies only.
 */

/** An ID token is a few KB at most. */
const MAX_LENGTH = 8 * 1024;

export function bearerToken(header: string | null | undefined): string | null {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]*)$/i.exec(header?.trim() ?? "")?.[1];
  return token && token.length <= MAX_LENGTH ? token : null;
}
