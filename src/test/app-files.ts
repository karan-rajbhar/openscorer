import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { vi } from "vitest";

/** The app's own code, whose names (`@/ui/list`) mean nothing to the site's tests. */
export const APP = join(process.cwd(), "mobile/src");
const pathOf = (file: string) => [".tsx", ".ts"].map((end) => join(APP, file + end)).find(existsSync)!;

/**
 * These files of the app, for a test that draws them, with what they bring
 * in, by the names they use for it: what `real` names is the app's own, and
 * so on from there. All else is taken from `page`.
 */
export function standIn(files: readonly string[], real: RegExp, page: object): void {
  const seen = new Set<string>();
  const follow = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, name] of readFileSync(pathOf(file), "utf8").matchAll(/ from "((?:@|\.\.?)\/[^"]+)"/g)) {
      const to = name!.startsWith("@/") ? name!.slice(2) : join(dirname(file), name!);
      const path = pathOf(to);
      const own = real.test(to);
      if (name!.startsWith("@/")) vi.doMock(name!, () => (own ? vi.importActual(path) : page));
      if (own) follow(to);
      else vi.doMock(path, () => page);
    }
  };
  files.forEach(follow);
}
