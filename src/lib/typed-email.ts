/**
 * An email address as somebody typed or pasted it, the way accounts are
 * looked up by it. What a mail app or a chat puts around one falls away
 * ("Asha Rao <asha@example.com>,"). Null when what is left is not one whole
 * address: an invitation to it would never find its person.
 */
export function typedEmail(text: string): string | null {
  if (typeof text !== "string" || text.length > 400) return null;
  const email = (/<([^<>]*)>/.exec(text)?.[1] ?? text)
    .toLowerCase()
    .replace(/^(?:mailto:|[\s"'(,;])+/, "")
    .replace(/[\s"'),;.]+$/, "");
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@.<>()",;:]{2,}$/.test(email)
    ? email
    : null;
}
