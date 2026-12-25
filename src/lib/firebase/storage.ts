/**
 * Firebase Storage facade (server only).
 *
 * The former Supabase buckets (`team-logos`, `club-assets`) become folders
 * inside the project's default bucket. Files are served through tokenised
 * download URLs, which work identically against the Storage emulator.
 */

import "server-only";
import { getAdminStorage } from "./admin";
import {
  EMULATOR_PORTS,
  firebaseEmulatorHost,
  firebaseStorageBucket,
  useFirebaseEmulators,
} from "./config";

export interface UploadOptions {
  contentType?: string;
  upsert?: boolean;
  cacheControl?: string;
  /**
   * The file never changes once written (a fresh path and download token
   * per upload, e.g. logos): browsers and the Storage CDN keep it for a
   * year instead of revalidating it every hour.
   */
  immutable?: boolean;
}

/** Also set on older uploads by scripts/migrate-storage-cache-headers.mjs. */
export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

export interface StorageError {
  message: string;
}

function objectPath(folder: string, path: string): string {
  return `${folder}/${path.replace(/^\/+/, "")}`;
}

/** Where the files uploaded here are served from. */
const DOWNLOADS = `${
  useFirebaseEmulators
    ? `http://${firebaseEmulatorHost}:${EMULATOR_PORTS.storage}`
    : "https://firebasestorage.googleapis.com"
}/v0/b/${firebaseStorageBucket}/o/`;

export function publicDownloadUrl(fullPath: string, token: string): string {
  return `${DOWNLOADS}${encodeURIComponent(fullPath)}?alt=media&token=${token}`;
}

/**
 * Whether `url` is a file uploaded here (`publicDownloadUrl`). Read as a
 * browser reads it: `…/o/../../other/…` begins the same and opens another's.
 */
export function isUploadedHere(url: string): boolean {
  try {
    return new URL(url).href.startsWith(DOWNLOADS);
  } catch {
    return false;
  }
}

function cacheControlOf(options?: UploadOptions): string {
  if (options?.cacheControl != null) return options.cacheControl;
  return options?.immutable ? IMMUTABLE_CACHE_CONTROL : "public, max-age=3600";
}

export interface StoredFile {
  path: string;
  fullPath: string;
  /**
   * The link anyone can open. It is given only here, with the upload: it
   * carries the key the file was saved with, and without it storage
   * refuses the file.
   */
  publicUrl: string;
}

export class StorageFolder {
  constructor(private readonly folder: string) {}

  async upload(
    path: string,
    body: File | Blob | ArrayBuffer | Uint8Array | Buffer,
    options?: UploadOptions,
  ): Promise<{
    data: StoredFile | null;
    error: StorageError | null;
  }> {
    try {
      const fullPath = objectPath(this.folder, path);
      const bucket = getAdminStorage().bucket(firebaseStorageBucket);
      const file = bucket.file(fullPath);
      if (!options?.upsert) {
        const [exists] = await file.exists();
        if (exists) {
          return {
            data: null,
            error: { message: "The resource already exists" },
          };
        }
      }
      const buffer = await toBuffer(body);
      const token = crypto.randomUUID();
      const contentType =
        options?.contentType ??
        (typeof body === "object" &&
        "type" in body &&
        typeof body.type === "string" &&
        body.type
          ? body.type
          : "application/octet-stream");
      await file.save(buffer, {
        resumable: false,
        contentType,
        metadata: {
          contentType,
          cacheControl: cacheControlOf(options),
          metadata: { firebaseStorageDownloadTokens: token },
        },
      });
      const publicUrl = publicDownloadUrl(fullPath, token);
      return { data: { path, fullPath, publicUrl }, error: null };
    } catch (err) {
      return {
        data: null,
        error: {
          message: err instanceof Error ? err.message : "Upload failed",
        },
      };
    }
  }

  async remove(
    paths: string[],
  ): Promise<{ data: string[] | null; error: StorageError | null }> {
    try {
      const bucket = getAdminStorage().bucket(firebaseStorageBucket);
      await Promise.all(
        paths.map((p) =>
          bucket
            .file(objectPath(this.folder, p))
            .delete({ ignoreNotFound: true }),
        ),
      );
      return { data: paths, error: null };
    } catch (err) {
      return {
        data: null,
        error: {
          message: err instanceof Error ? err.message : "Delete failed",
        },
      };
    }
  }

  /** Every file in the folder `path` of this one. */
  async removeAll(path: string): Promise<void> {
    await getAdminStorage()
      .bucket(firebaseStorageBucket)
      // The slash: "a1/" is not the beginning of "a11/".
      .deleteFiles({ prefix: `${objectPath(this.folder, path)}/` });
  }
}

async function toBuffer(
  body: File | Blob | ArrayBuffer | Uint8Array | Buffer,
): Promise<Buffer> {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (body instanceof Uint8Array) return Buffer.from(body);
  return Buffer.from(await body.arrayBuffer());
}

const isMissing = (err: unknown) => (err as { code?: unknown }).code === 404;

/**
 * Moves a file, folder and all, and gives it the key `key`: the link it had
 * opens nothing any more. Can be done again, one that was moved is as good.
 * The new link; null: there is no such file.
 */
async function move(
  from: string,
  to: string,
  key: string,
  options?: UploadOptions,
): Promise<string | null> {
  const bucket = getAdminStorage().bucket(firebaseStorageBucket);
  const [file, moved] = [bucket.file(from), bucket.file(to)];
  try {
    const [{ contentType }] = await file.getMetadata();
    // All of it: a copy that is told something takes over nothing by itself.
    await file.copy(moved, {
      contentType,
      cacheControl: cacheControlOf(options),
      metadata: { firebaseStorageDownloadTokens: key },
    });
    await file.delete({ ignoreNotFound: true });
  } catch (err) {
    if (!isMissing(err)) throw err;
    // Moved already, before or at the same moment? Its key says so.
    const [there] = await moved.getMetadata().catch((none: unknown) => {
      if (isMissing(none)) return [null];
      throw none;
    });
    if (there?.metadata?.firebaseStorageDownloadTokens !== key) return null;
  }
  return publicDownloadUrl(to, key);
}

export const storage = {
  from(folder: string): StorageFolder {
    return new StorageFolder(folder);
  },
  move,
};
