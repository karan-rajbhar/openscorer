// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isAuctionReportPath,
  isClubStatsReportPath,
  isMatchReportPath,
  isReportPath,
} from "./report-route";

const REPORTS = [
  "/matches/m1/report",
  "/matches/m1/report/",
  "/clubs/c1/stats-report",
  "/clubs/c1/stats-report/",
  "/tournaments/t1/auction/report",
  "/tournaments/t1/auction/report/",
];

const NOT_REPORTS = [
  "/",
  "/matches/m1",
  "/matches/m1/score",
  "/matches/m1/report/print",
  "/clubs/c1",
  "/clubs/c1/stats.csv",
  "/clubs/c1/report",
  "/tournaments",
  "/tournaments/t1",
  "/tournaments/t1/auction",
  "/tournaments/t1/auction/",
  "/tournaments/t1/auction/run",
  "/tournaments/t1/auction/register",
  "/tournaments/t1/auction/report/print",
  "/tournaments/t1/report",
  "/tournaments/auction/report",
  "/matches/m1/auction/report",
  "/overlay/auction/t1",
];

describe("report paths", () => {
  it("knows the auction report, and no other tournament page", () => {
    expect(isAuctionReportPath("/tournaments/t1/auction/report")).toBe(true);
    expect(isAuctionReportPath("/tournaments/t1/auction/report/")).toBe(true);
    for (const path of NOT_REPORTS) {
      expect(isAuctionReportPath(path), path).toBe(false);
    }
    expect(isAuctionReportPath(null)).toBe(false);
    expect(isAuctionReportPath(undefined)).toBe(false);
  });

  it("counts the match, club statistics and auction reports as report pages", () => {
    for (const path of REPORTS) expect(isReportPath(path), path).toBe(true);
    for (const path of NOT_REPORTS)
      expect(isReportPath(path), path).toBe(false);
    expect(isReportPath(null)).toBe(false);
  });

  it("keeps each report to its own path", () => {
    expect(isMatchReportPath("/tournaments/t1/auction/report")).toBe(false);
    expect(isClubStatsReportPath("/tournaments/t1/auction/report")).toBe(false);
    expect(isAuctionReportPath("/matches/m1/report")).toBe(false);
    expect(isAuctionReportPath("/clubs/c1/stats-report")).toBe(false);
  });
});

describe("the theme script that runs before paint", () => {
  // `app/layout.tsx` repeats the report paths in an inline script, which
  // cannot import this module. A report it misses flashes dark for a
  // reader whose theme is dark, before the provider makes it light.
  const layout = readFileSync(
    join(process.cwd(), "src/app/layout.tsx"),
    "utf8",
  );
  const written = /if\(\/(.+?)\/\.test\(p\)\)return;/.exec(layout)?.[1];

  it("leaves the same pages light as isReportPath", () => {
    expect(written).toBeTruthy();
    // The script is a template literal: its backslashes are doubled.
    const inline = new RegExp(written!.replace(/\\\\/g, "\\"));
    for (const path of [...REPORTS, ...NOT_REPORTS]) {
      expect(inline.test(path), path).toBe(isReportPath(path));
    }
  });
});
