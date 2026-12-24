/**
 * The path of an uploaded picture inside its Storage folder
 * (`user-avatars/`), from its download URL; null for any other picture
 * (Google's, none) or one that is not of `id`'s own.
 */
export function ownFilePath(
  url: string | null | undefined,
  folder: string,
  id: string,
): string | null {
  const encoded = /\/o\/([^/?#]+)/.exec(url ?? "")?.[1];
  if (!encoded) return null;
  let path: string;
  try {
    path = decodeURIComponent(encoded);
  } catch {
    return null;
  }
  return path.startsWith(`${folder}/${id}/`)
    ? path.slice(folder.length + 1)
    : null;
}

export const ownPhotoPath = (url: string | null | undefined, userId: string) =>
  ownFilePath(url, "user-avatars", userId);
