import { afterEach, describe, expect, it, vi } from "vitest";
import { auctionFiles, clubFiles, matchReport, nameOf, rowsOf, type AppFile } from "../../../mobile/src/files/app-files";
import { summarise } from "~/lib/auction/summary";
import { makeInnings, makeMatch } from "~/test/factories";
import { next, server, start } from "../app-auction/__fixtures__/hall";

const report: AppFile = { kind: "pdf", called: "the report", note: "", name: "Harbour Kites v Mill Owls", from: "/x" };
const sent = (name: string) => `inline; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`;
const bytes = (name: string) => new TextEncoder().encode(name).length;

describe("the name of a file", () => {
  it("is the one the site sends along, with every letter of it", () => {
    expect(nameOf(report, sent("Harbour Kites v Mill Owls, 20 Jul 2026.pdf"))).toBe("Harbour Kites v Mill Owls, 20 Jul 2026.pdf");
    expect(nameOf(report, sent("हार्बर काइट्स.pdf"))).toBe("हार्बर काइट्स.pdf");
    // Another order, and something behind it.
    expect(nameOf(report, "attachment; filename*=UTF-8''Owls%20batting.pdf; filename=\"x.pdf\"")).toBe("Owls batting.pdf");
  });

  it("is ours when none comes, or one that cannot be read", () => {
    for (const none of [null, "inline", "inline; filename=\"report.pdf\"", "inline; filename*=UTF-8''%E0%A4%A"]) {
      expect(nameOf(report, none)).toBe("Harbour Kites v Mill Owls.pdf");
    }
  });

  it("holds nothing a phone would take for a folder or refuse", () => {
    expect(nameOf(report, sent("U/19 v U\\17.pdf"))).toBe("U 19 v U 17.pdf");
    expect(nameOf(report, sent("../../Kites: \"A\" <1> |2| *3* #4? 50% [5] {6} ^7^ `8`\n.pdf"))).toBe("Kites A 1 2 3 4 50 5 6 7 8.pdf");
    expect(nameOf(report, sent(".hidden.pdf"))).toBe("hidden.pdf");
    expect(nameOf({ ...report, name: "///" }, null)).toBe("report.pdf");
  });

  it("keeps its ending, once", () => {
    expect(nameOf(report, sent("Kites.PDF"))).toBe("Kites.pdf");
    expect(nameOf({ ...report, kind: "csv", name: "Kites statistics" }, null)).toBe("Kites statistics.csv");
  });

  it("keeps 80 letters, and is cut where a phone could not store it", () => {
    const long = "A".repeat(80);
    expect(nameOf(report, sent(`${long}.pdf`))).toBe(`${long}.pdf`);
    const cut = nameOf(report, sent(`${"क".repeat(300)}.pdf`));
    // Three bytes a letter, and room for the "(1)" of a second one.
    expect(cut).toMatch(/^क+\.pdf$/);
    expect(bytes(cut)).toBeLessThan(230);
    expect(nameOf(report, sent(`${"😀".repeat(100)}.pdf`))).toMatch(/^(😀)+\.pdf$/);
  });
});

describe("where a file is made", () => {
  const zone = (timeZone: string | undefined) =>
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
  afterEach(() => vi.restoreAllMocks());

  it("a report has its dates by the phone's clock", () => {
    zone("Asia/Kolkata");
    expect(matchReport(makeMatch({ innings: [makeInnings({ total_balls: 1 })] }))?.from).toBe("/matches/m1/report.pdf?tz=Asia%2FKolkata");
    // The day is in the name of both.
    expect(clubFiles({ id: "c1", name: "Harbour CC" }).map((f) => f.from)).toEqual(["/clubs/c1/stats-report.pdf?tz=Asia%2FKolkata", "/clubs/c1/stats.csv?tz=Asia%2FKolkata"]);
    expect(clubFiles({ id: "c1", name: "Harbour CC" }, "bowling").map((f) => f.from)).toEqual(["/clubs/c1/stats-report.pdf?tab=bowling&tz=Asia%2FKolkata", "/clubs/c1/stats.csv?tab=bowling&tz=Asia%2FKolkata"]);
  });

  it("asks without one where the phone does not know its own", () => {
    zone(undefined);
    expect(clubFiles({ id: "c1", name: "Harbour CC" })[0]!.from).toBe("/clubs/c1/stats-report.pdf");
  });
});

describe("the report of a match", () => {
  it("is there from the first ball on, a wide too", () => {
    expect(matchReport(makeMatch({ status: "scheduled" }))).toBeNull();
    expect(matchReport(makeMatch({ status: "live", innings: [makeInnings()] }))).toBeNull();
    expect(matchReport(makeMatch({ status: "abandoned", innings: [makeInnings()] }))).toBeNull();
    expect(matchReport(makeMatch({ status: "live", innings: [makeInnings({ total_runs: 1, extras_wides: 1 })] }))).not.toBeNull();
    expect(matchReport(makeMatch({ status: "completed", innings: [makeInnings({ total_balls: 120 })] }))?.name).toBe("Royal Tigers v Coastal Kings");
  });

  it("is another one after each ball, and at the end", () => {
    const at = (total_balls: number, status: "live" | "completed" = "live") => matchReport(makeMatch({ status, innings: [makeInnings({ total_balls })] }))!.state;
    expect(at(6)).toBe(at(6));
    expect(new Set([at(6), at(7), at(7, "completed")]).size).toBe(3);
    // The same total, and another batter has the four: that report is an old one too.
    const with4 = (user_id: string) => matchReport(makeMatch({ innings: [makeInnings({ total_balls: 6, batting_performances: [{ user_id, runs_scored: 4 }] as never })] }))!.state;
    expect(with4("p1")).toBe(with4("p1"));
    expect(with4("p1")).not.toBe(with4("p2"));
    // Nor has one with a name put right the old one.
    expect(matchReport(makeMatch({ venue: "Hall", innings: [makeInnings({ total_balls: 6 })] }))!.state).not.toBe(matchReport(makeMatch({ venue: "Hall 2", innings: [makeInnings({ total_balls: 6 })] }))!.state);
  });
});

describe("the files of an auction", () => {
  const filesOf = (hall: ReturnType<typeof server>) => {
    const { auctions: auction, auction_pool: pool, auction_results: results, auction_live: live } = hall.docs();
    return auctionFiles({ id: "t1", auction, pool, results, sum: summarise(auction, pool, results, live), status: live?.status ?? auction.status });
  };
  const sold = [start, next("p1"), { type: "bid", team_id: "lions", amount: 200 } as const, { type: "sell" } as const];

  it("are there once it is over, and somebody is in a team", () => {
    expect(filesOf(server({}, sold))).toEqual([]);
    expect(filesOf(server({}, [start, { type: "finish" }]))).toEqual([]);
    const files = filesOf(server({}, [...sold, { type: "finish" }]));
    expect(files.map((f) => f.kind)).toEqual(["pdf", "csv", "csv"]);
    expect(files[0]!.from).toMatch(/^\/tournaments\/t1\/auction\/report\.pdf(\?tz=|$)/);
  });

  it("the app writes the spreadsheets itself", () => {
    const [, squads, players] = filesOf(server({}, [...sold, { type: "finish" }]));
    const text = (file?: AppFile) => (file!.from as () => string)();
    expect(text(squads)).toContain("Lions,Player p1");
    expect(text(squads)).not.toContain("Player p2");
    expect(text(players)).toContain("Player p2,Not auctioned");
    expect(nameOf(squads!, null)).toMatch(/^Harvest Cup.* auction squads, \d+ \w+ \d{4}\.csv$/);
  });

  it("are new ones after a trade", () => {
    const hall = server({}, [...sold, { type: "finish" }]);
    const { auctions: auction, auction_pool: pool, auction_results: results } = hall.docs();
    const at = (version: number) => auctionFiles({ id: "t1", auction, pool, results: { ...results, version }, sum: summarise(auction, pool, results, null), status: "finished" })[0]!.state;
    expect(at(3)).not.toBe(at(4));
  });
});

describe("what a list offers for a file", () => {
  it("sharing and downloading, where the phone has a Downloads we may use", () => {
    expect(rowsOf({ ...report, note: "PDF with every over" }, "downloads")).toEqual([
      { how: "share", title: "Share the report", note: "PDF with every over" },
      { how: "save", title: "Download the report", note: "Into your phone's Downloads" },
    ]);
  });

  // The phone's own share sheet has "Save to Files" there: two rows would do the same.
  it("one row where both are the same", () => {
    expect(rowsOf({ ...report, note: "PDF with every over" }, "share sheet")).toEqual([{ how: "share", title: "Share or save the report", note: "PDF with every over" }]);
  });

  // Android before 10: its share sheet only sends.
  it("sharing alone where there is no place to save it", () => {
    expect(rowsOf({ ...report, note: "PDF with every over" }, null)).toEqual([{ how: "share", title: "Share the report", note: "PDF with every over" }]);
  });
});
