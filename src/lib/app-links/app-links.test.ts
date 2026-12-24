import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { GET } from "~/app/.well-known/assetlinks.json/route";
import { auctionRegistrationPath } from "~/components/auction/registration-message";
import { invitedTo } from "~/lib/invited";
import { appRewrites } from "~/lib/next-rewrites.mjs";
import { config as proxyConfig } from "~/proxy";
import { landingOf } from "../../../mobile/src/links/where";

const SITE = "https://openscorer.in";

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
const SITE_PAGES = pagesIn("src/app", /(^|\/)(page\.tsx|route\.tsx?)$/);
const APP_PAGES = pagesIn("mobile/src/app", /((^|\/)index)?\.tsx?$/);

interface IntentFilter {
  action: string;
  autoVerify?: boolean;
  data: Record<string, string>[];
  category: string[];
}
const { expo } = JSON.parse(readFileSync(join(process.cwd(), "mobile/app.json"), "utf8")) as {
  expo: { android: { package: string; intentFilters: IntentFilter[] } };
};
const FILTER = expo.android.intentFilters[0]!;
const FOLDERS = FILTER.data.map((d) => d.pathPrefix!);

/** What the site makes, the app shares and saves itself. */
const isFile = (page: string) => /\/(report|stats-report)$|\.(pdf|csv)$/.test(page);
const taken = (page: string) => FOLDERS.some((folder) => `${page}/`.startsWith(folder));
const open = (page: string) => page.replace(/\[id\]/g, "abc123");

describe("a link to the site, tapped on a phone with the app", () => {
  it("knows the pages of both", () => {
    expect([...SITE_PAGES]).toEqual(expect.arrayContaining(["/", "/clubs/[id]", "/tournaments/[id]/auction/run", "/clubs/[id]/stats.csv"]));
    expect([...APP_PAGES]).toEqual(expect.arrayContaining(["/", "/clubs", "/players", "/matches/[id]", "/matches/[id]/score", "/matches/[id]/stream"]));
    expect([...APP_PAGES].filter((p) => /[_+]/.test(p))).toEqual([]);
  });

  // A page added to the site or to the app is asked about here by itself.
  it.each([...SITE_PAGES].filter(taken))("%s opens in the app when it has that page, else in the in-app browser", (page) => {
    const link = `${SITE}${open(page)}?tab=scorecard`;
    const landing = landingOf(link)!;
    if (APP_PAGES.has(page)) {
      expect(landing).toEqual({ page: `${open(page)}?tab=scorecard`, site: null });
    } else if (isFile(page)) {
      expect(landing.site).toBeNull();
      expect([...APP_PAGES].map(open)).toContain(landing.page.split("?")[0]);
    } else {
      expect(landing.site).toBe(link);
      expect([...APP_PAGES].map(open)).toContain(landing.page);
    }
  });

  it("puts the page it belongs to behind a page of the site", () => {
    const behind = (path: string) => landingOf(SITE + path)?.page;
    expect(behind("/matches/abc123/og")).toBe("/matches/abc123");
    expect(behind("/tournaments/abc123/auction/new")).toBe("/tournaments/abc123/auction");
    expect(behind("/dashboard")).toBe("/");
  });

  it("opens the page that hands out a report, with the sheet for it, and no browser", () => {
    for (const [path, page] of [
      ["/matches/abc123/report", "/matches/abc123?report=1"],
      ["/matches/abc123/report.pdf?tz=Asia%2FKolkata", "/matches/abc123?report=1"],
      ["/clubs/abc123/stats-report?tab=batting", "/clubs/abc123?files=batting"],
      ["/clubs/abc123/stats.csv?tab=mvp&tz=Asia%2FKolkata", "/clubs/abc123?files=mvp"],
      ["/clubs/abc123/stats-report?tab=../x", "/clubs/abc123?files=1"],
      ["/clubs/abc123/stats-report.pdf", "/clubs/abc123?files=1"],
      ["/clubs/abc123/stats.csv", "/clubs/abc123?files=1"],
      ["/tournaments/abc123/auction/report/", "/tournaments/abc123/auction"],
      ["/tournaments/abc123/auction/report.pdf", "/tournaments/abc123/auction"],
    ]) {
      expect(landingOf(SITE + path), path).toEqual({ page, site: null });
    }
    // Not where there is none.
    expect(landingOf(`${SITE}/teams/abc123/report`)?.site).toBe(`${SITE}/teams/abc123/report`);
    expect(landingOf(`${SITE}/matches/a%2Fb/report`)).toEqual({ page: "/matches", site: `${SITE}/matches/a%2Fb/report` });
  });

  // The site has it in a tab, the app on a page of its own.
  it("opens the auction for a link to its tab", () => {
    expect(landingOf(`${SITE}/tournaments/abc123?tab=auction`)).toEqual({ page: "/tournaments/abc123/auction", site: null });
    // Each part of the tab is a page too; what the app does not know leads to the auction.
    expect(landingOf(`${SITE}/tournaments/abc123?tab=auction&part=players`)).toEqual({ page: "/tournaments/abc123/auction/players", site: null });
    expect(landingOf(`${SITE}/tournaments/abc123?tab=auction&part=results`)).toEqual({ page: "/tournaments/abc123/auction", site: null });
    expect(landingOf(`${SITE}/tournaments/abc123?tab=teams`)?.page).toBe("/tournaments/abc123?tab=teams");
    expect(landingOf(`${SITE}/tournaments/create?tab=auction`)?.page).toBe("/tournaments/create?tab=auction");
  });

  // Everybody in the group taps it, and most have never signed in.
  it("opens the form for an auction in the app, from the link the organisers send", () => {
    const path = auctionRegistrationPath("abc123");
    expect(landingOf(SITE + path)).toEqual({ page: path, site: null });
    expect(APP_PAGES).toContain(auctionRegistrationPath("[id]"));
  });

  it("never ends on a page the app does not have, however deep the link", () => {
    const link = `${SITE}/teams/abc123/something/new?x=1#there`;
    expect(landingOf(link)).toEqual({ page: "/teams/abc123", site: link });
  });

  // Such an id names another document, or none: the page would only break.
  it("does not take what cannot be an id for one", () => {
    for (const odd of ["a%2Fb", "a%20b", "..%2f..", "a%00"]) {
      expect(landingOf(`${SITE}/matches/${odd}/score`)).toEqual({ page: "/matches", site: `${SITE}/matches/${odd}/score` });
    }
  });

  it("reads links as people send them", () => {
    expect(landingOf(`${SITE}/matches/abc123/`)?.page).toBe("/matches/abc123");
    expect(landingOf("HTTPS://OpenScorer.in/matches/abc123")?.page).toBe("/matches/abc123");
    expect(landingOf(`${SITE}/players/@sample.player`)).toEqual({ page: "/players/@sample.player", site: null });
    // As some apps write the same link.
    expect(landingOf(`${SITE}/players/%40sample.player`)).toEqual({ page: "/players/@sample.player", site: null });
    expect(landingOf(`${SITE}/matches/`)).toEqual({ page: "/matches", site: null });
    expect(landingOf(SITE)).toEqual({ page: "/", site: null });
  });

  // Its secret is made of what an id is made of.
  it("opens a player's own link in the app", () => {
    expect(landingOf(`${SITE}/join/Xk3_-9aQ`)).toEqual({ page: "/join/Xk3_-9aQ", site: null });
    expect(APP_PAGES).toContain("/join/[id]");
    expect(taken("/join/[id]")).toBe(true);
  });

  it("keeps what the link to a team's group asks for", () => {
    expect(landingOf(`${SITE}/teams/abc123?tab=squad&me=1`)?.page).toBe("/teams/abc123?tab=squad&me=1");
  });

  // The message's own link: the page then says whom it is for.
  it("opens an invitation on the page it is to, and keeps the email", () => {
    for (const page of ["/matches/abc123/score", "/clubs/abc123", "/teams/abc123?tab=squad", "/tournaments/abc123/auction"]) {
      const link = invitedTo(page, "new+1@example.com");
      expect(landingOf(SITE + link)).toEqual({ page: link, site: null });
      expect(taken(page.replace("abc123", "[id]").replace(/\?.*/, ""))).toBe(true);
    }
  });

  it("leaves every other link as it is", () => {
    for (const link of [
      "openscorer:///",
      "openscorer://matches/abc123",
      "/matches/abc123",
      "",
      "https://openscorer.in.example.com/matches/abc123",
      "https://example.com/matches/abc123",
      "http://openscorer.in/matches/abc123",
    ]) {
      expect(landingOf(link), link).toBeNull();
    }
  });
});

describe("the links Android gives the app", () => {
  it("are the site's, checked with the site, and by folder", () => {
    expect(expo.android.intentFilters).toHaveLength(1);
    expect(FILTER).toMatchObject({ action: "VIEW", autoVerify: true });
    expect([...FILTER.category].sort()).toEqual(["BROWSABLE", "DEFAULT"]);
    // `pathPrefix` alone: Android below 12 passes over `pathAdvancedPattern`,
    // and one line without a path takes every link to the site.
    for (const { pathPrefix, ...rest } of FILTER.data) {
      expect(pathPrefix).toMatch(/^\/[a-z]+\/$/);
      expect(rest).toEqual({ scheme: "https", host: "openscorer.in" });
    }
  });

  it("cover every page about one thing that the app and the site share", () => {
    const shared = [...APP_PAGES].filter((page) => page.includes("[id]") && SITE_PAGES.has(page));
    expect(shared.length).toBeGreaterThan(4);
    expect(shared.filter((page) => !taken(page))).toEqual([]);
  });
});

describe("/.well-known/assetlinks.json", () => {
  const PATH = "/.well-known/assetlinks.json";

  it("names the app and the keys it is signed with", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
    const body = (await res.json()) as { relation: string[]; target: Record<string, unknown> }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
    expect(body[0]!.target).toMatchObject({ namespace: "android_app", package_name: expo.android.package });
    const keys = body[0]!.target.sha256_cert_fingerprints as string[];
    // Android compares them letter by letter.
    for (const key of keys) expect(key).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    expect(keys.map((key) => key.replace(/:/g, "").toLowerCase())).toContain("7677c21a7cf0aed8077fe91292bc28a6e4513b2565a936aed65fc132ba9b1504");
  });

  it("is served at that address, with nothing in between", () => {
    expect(SITE_PAGES).toContain(PATH);
    const { beforeFiles, afterFiles, fallback } = appRewrites();
    const guarded = proxyConfig.matcher.map((m) => (typeof m === "string" ? m : m.source));
    const inBetween = [...guarded, ...[...beforeFiles, ...afterFiles, ...fallback].map((r) => r.source)];
    expect(inBetween.filter((source) => getPathMatch(source)(PATH))).toEqual([]);
  });
});
