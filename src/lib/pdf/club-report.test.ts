// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { STATS_TABS, type StatsTab } from "~/lib/club-stats-export";
import type { ClubStatsExport } from "~/lib/firebase/club-stats-data";
import { close, faultsOf, texts } from "~/test/pdf-pages";
import { playedSeason } from "~/test/played-season";
import { clubReportPdf } from "./club-report";

vi.mock("server-only", () => ({}));

const url = "https://openscorer.in/clubs/650e8400-e29b-41d4-a716-446655440001";
const now = new Date("2026-12-24T20:00:00Z");
const draw = (stats: ClubStatsExport, tab?: StatsTab, zone = "Asia/Kolkata") => clubReportPdf(stats, { url, zone, tab, now });

async function said(...given: Parameters<typeof draw>) {
  const pdf = await draw(...given);
  return { ...pdf, texts: texts(pdf.pieces), first: texts(pdf.pieces.filter((p) => p.page === 1)) };
}

const long = Array.from({ length: 24 }, (_, i) => `${"ABCDEFGHIJKLMNOPQRSTUVWX"[i]} Venkatasubramanian Ramachandran Iyengar`.slice(0, 40));
const CLUBS: Record<string, () => ClubStatsExport> = {
  "five players": () => playedSeason({ players: 5, matches: 3 }),
  "twenty players": () => playedSeason(),
  "sixty players": () => playedSeason({ players: 60, matches: 30, dice: 7 }),
  "two hundred and fifty players": () => playedSeason({ players: 250, matches: 90, dice: 3 }),
  "names of forty letters": () => playedSeason({ players: 24, names: long, club: { name: "Greater Riverside Municipal Kites and Friends of Cricket Association" } }),
  "names in other scripts": () => playedSeason({ players: 7, names: ["इशान वर्मा", "ક્રિષ્ના પટેલ", "கார்த்திக் சுப்பிரமணியம்", "Zoë D'Souza"], club: { name: "गली क्रिकेट क्लब", short_name: null } }),
  "nobody yet": () => playedSeason({ players: 0, matches: 0 }),
};

describe.each(Object.entries(CLUBS))("the statistics of a club with %s", (_, play) => {
  const stats = play();

  it.each([undefined, ...STATS_TABS])("have everything in its place, whole and large enough to read (%s)", async (tab) => {
    expect(faultsOf(await draw(stats, tab))).toEqual([]);
  });

  it("have each table in the order and with the rank of its leaderboard, every player with every figure in one line", async () => {
    const all = `${(await said(stats)).texts.map(close).join("|")}|`;
    const { mvp, batting, bowling, fielding } = stats.data;
    const line = <E extends { name: string }>(list: readonly E[], by: (e: E) => number, figures: (e: E) => (string | number)[]) =>
      list.map((e) => ["", list.filter((other) => by(other) > by(e)).length + 1, close(e.name), ...figures(e), ""].join("|").replace(/—/g, "–"));
    const tables = {
      Points: line(mvp, (e) => e.totalPoints, (e) => [e.matches, e.battingPoints, e.bowlingPoints, e.fieldingPoints, e.totalPoints]),
      Batting: line(batting, (e) => e.runs, (e) => [e.innings, e.notOuts, e.runs, e.balls, e.highestScoreDisplay, e.averageDisplay, e.strikeRateDisplay, e.fours, e.sixes, e.fifties, e.centuries]),
      Bowling: line(bowling, (e) => e.wickets, (e) => [e.innings, e.overs, e.maidens, e.runsConceded, e.wickets, e.bestBowling.display, e.averageDisplay, e.economyDisplay, e.threeWickets, e.fiveWickets]),
      Fielding: line(fielding, (e) => e.totalDismissals, (e) => [e.catches, e.stumpings, e.runOuts, e.totalDismissals]),
    };
    for (const [label, rows] of Object.entries(tables)) {
      // Each row after the one before it.
      let at = all.indexOf(`|${label}${rows.length}player`);
      const missing = rows.filter((row) => (at = all.indexOf(row, at)) < 0);
      expect(missing).toEqual([]);
    }
  });
});

describe("a club's report", () => {
  it("begins with what the club has done, its records and who has the most points", async () => {
    const stats = CLUBS["five players"]!();
    const { first, pages } = await said(stats);
    expect(first).toEqual(expect.arrayContaining(["OpenScorer", "Club statistics", "openscorer.in/clubs/650e8400-e29b-41d4-a716-446655440001", "Harbour Kites Cricket Club", "HC"]));
    const [runs, wickets] = [stats.data.batting.reduce((n, e) => n + e.runs, 0), stats.data.bowling.reduce((n, e) => n + e.wickets, 0)];
    expect(first.join("|")).toContain(`|Matches|3|Players|${stats.rows.length}|Runs scored|${runs.toLocaleString("en-IN")}|Wickets taken|${wickets}|`);
    for (const record of ["Most runs", "Highest score", "Most sixes", "Most wickets", "Best bowling", "Top fielder"]) expect(first).toContain(record);
    expect(first.filter((t) => /^(Points|Batting|Bowling|Fielding) \d+ players?$/.test(t))).toEqual([`Points ${stats.rows.length} players`, `Batting ${stats.data.batting.length} players`, `Bowling ${stats.data.bowling.length} players`, `Fielding ${stats.data.fielding.length} players`]);
    expect(pages).toBe(1);
  });

  it("is short: sixty players on four pages, all of them on the first", async () => {
    const stats = CLUBS["sixty players"]!();
    const { pages, first, bytes } = await said(stats);
    expect(pages).toBe(4);
    expect(stats.rows.filter((r) => !first.includes(r.name))).toEqual([]);
    expect(bytes.length).toBeLessThan(150_000);
  });

  it("says the day in the zone that was asked for, and is called by it", async () => {
    const stats = CLUBS["five players"]!();
    expect((await said(stats)).first.join("|")).toContain("25 Dec 2026");
    expect((await draw(stats)).name).toBe("Harbour Kites Cricket Club statistics, 25 Dec 2026.pdf");
    expect((await draw(stats, "batting", "UTC")).name).toBe("Harbour Kites Cricket Club batting, 24 Dec 2026.pdf");
    expect((await draw(playedSeason({ club: { name: 'Kites / "A" Team' } }))).name).toBe("Kites A Team statistics, 25 Dec 2026.pdf");
  });

  it("is one leaderboard alone when that was asked for, ranked by its own figure", async () => {
    const stats = CLUBS["twenty players"]!();
    const { texts: all, first } = await said(stats, "bowling");
    expect(first.join("|")).toContain("|Bowling, ranked by wickets · 12 matches · 25 Dec 2026|");
    expect(all.filter((t) => /^(Points|Batting|Bowling|Fielding) \d/.test(t))).toEqual([`Bowling ${stats.data.bowling.length} players`]);
    const best = stats.data.bowling[0]!;
    expect(all.join("|")).toContain(["", 1, best.name, best.matches, best.innings, best.overs, best.maidens, best.runsConceded, best.wickets, best.bestBowling.display].join("|"));
  });

  it("says of the points what they are made of", async () => {
    const stats = CLUBS["twenty players"]!();
    expect((await said(stats, "mvp")).first.join("|")).toContain("|Points, ranked by batting, bowling and fielding together · 12 matches · ");
    expect((await said(stats)).first).toContain("Points for batting, bowling and fielding, added together. Players level on points share a rank.");
  });

  it("says so when there is nothing yet, with no empty table", async () => {
    const nobody = CLUBS["nobody yet"]!();
    const { first, pages } = await said(nobody);
    expect(pages).toBe(1);
    expect(first).toContain("No statistics yet. Runs, wickets and records appear once the club plays matches.");
    expect(first).not.toContain("Matches");
    expect((await said(nobody, "fielding")).first).toContain("No fielding statistics yet. They appear once the club plays matches.");
  });
});
