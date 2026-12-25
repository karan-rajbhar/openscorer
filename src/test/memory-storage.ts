import { publicDownloadUrl, type storage } from "~/lib/firebase/storage";

/** The files of `~/lib/firebase/storage` in memory, each with the key that opens it. */
export function memoryStorage() {
  const files = new Map<string, string>();
  const its = {
    files,
    /** It does not answer. */
    fails: false,
    put(path: string, key = "first") {
      files.set(path, key);
      return publicDownloadUrl(path, key);
    },
    /** Whether anybody who has the link sees something. */
    opens(link: string) {
      const { pathname, searchParams } = new URL(link);
      return files.get(decodeURIComponent(pathname.split("/o/")[1]!)) === searchParams.get("token");
    },
    storage: {
      from: (folder: string) => ({
        remove: async (paths: string[]) => {
          if (its.fails) return { data: null, error: { message: "storage does not answer" } };
          for (const path of paths) files.delete(`${folder}/${path}`);
          return { data: paths, error: null };
        },
      }),
      move: async (from: string, to: string, key: string) => {
        if (its.fails) throw new Error("storage does not answer");
        if (files.delete(from)) files.set(to, key);
        return files.get(to) === key ? publicDownloadUrl(to, key) : null;
      },
    } as unknown as typeof storage,
  };
  return its;
}
