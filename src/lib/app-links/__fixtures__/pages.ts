import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The pages under a folder, by the path that opens them ("/clubs/[id]").
 * `file` is the end of a page's file name that is not in its path; files
 * such as `_layout` and `+not-found` are no pages.
 */
const pagesIn = (dir: string, file: RegExp) =>
  new Set(
    readdirSync(join(process.cwd(), dir), { recursive: true })
      .map((f) => String(f).replace(/\\/g, "/"))
      .filter((f) => file.test(f) && !/(^|\/)[_+][^/]*$/.test(f))
      .map((f) => {
        const parts = f.replace(file, "").split("/").filter((part) => part && !part.startsWith("("));
        return `/${parts.map((part) => (part.startsWith("[") ? "[id]" : part)).join("/")}`;
      }),
  );
export const SITE_PAGES = pagesIn("src/app", /(^|\/)(page\.tsx|route\.tsx?)$/);
export const APP_PAGES = pagesIn("mobile/src/app", /((^|\/)index)?\.tsx?$/);

interface IntentFilter {
  action: string;
  autoVerify?: boolean;
  data: Record<string, string>[];
  category: string[];
}
export const { expo } = JSON.parse(readFileSync(join(process.cwd(), "mobile/app.json"), "utf8")) as {
  expo: { android: { package: string; intentFilters: IntentFilter[] } };
};
export const FILTER = expo.android.intentFilters[0]!;
const FOLDERS = FILTER.data.map((d) => d.pathPrefix!);

/** Whether Android gives the app a link to this page. */
export const taken = (page: string) => FOLDERS.some((folder) => `${page}/`.startsWith(folder));
