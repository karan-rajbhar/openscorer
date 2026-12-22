/**
 * The path of an uploaded profile photo inside its Storage folder
 * (`user-avatars/`), from the download URL on the profile; null for any
 * other picture (Google's, none) or one that is not `userId`'s.
 */
export function ownPhotoPath(
  url: string | null | undefined,
  userId: string,
): string | null {
  const encoded = /\/o\/([^/?#]+)/.exec(url ?? "")?.[1];
  if (!encoded) return null;
  let path: string;
  try {
    path = decodeURIComponent(encoded);
  } catch {
    return null;
  }
  const prefix = `user-avatars/${userId}/`;
  return path.startsWith(prefix) ? path.slice("user-avatars/".length) : null;
}
