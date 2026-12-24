// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { buildMatchReport } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import { playedMatch } from "~/test/played-match";
import { ownWords } from "./first-page";
import type { Pdf } from "./flow";
import { matchReportPdf } from "./match-report";
import { PAGE, type Piece, type Rect } from "./paper";

vi.mock("server-only", () => ({}));

const URL = "https://openscorer.in/matches/950e8400-e29b-41d4-a716-446655440001";
const draw = (match: Match, zone = "Asia/Kolkata") => matchReportPdf(match, { url: URL, zone, now: new Date("2026-07-20T14:00:00Z") });

const names = (first: string) => Array.from({ length: 20 }, (_, i) => `${first} ${"ABCDEFGHIJKLMNOPQRST"[i]}`);
const long = (first: string) => names(first).map((n) => `${n} Venkatasubramanian Ramachandran Iyengar`.slice(0, 40));
const about = {
  id: "950e8400-e29b-41d4-a716-446655440001",
  title: "Harbour Kites vs Mill Owls",
  team1: { id: "t1", name: "Harbour Kites", short_name: "HK" },
  team2: { id: "t2", name: "Mill Owls", short_name: "MOW" },
  venue: "Riverside Oval", scheduled_at: "2026-07-20T18:45:00.000Z", toss_winner_team_id: "t2", toss_decision: "bowl",
  umpire1_name: "Umpire One", scorer_name: "Scorer One", ball_type: "Leather",
  tournament: { id: "cup", name: "Riverside Winter Cup" }, club: { id: "club", name: "Riverside Cricket Club" },
} satisfies Partial<Match>;

const MATCHES: Record<string, () => Match> = {
  "a T20": () => playedMatch({ dice: 5, match: about }),
  "six overs with seven a side": () => playedMatch({ dice: 3, players: 7, match: { ...about, overs_per_innings: 6 } }),
  "a Test": () => playedMatch({ dice: 11, match: { ...about, match_format: "Test", overs_per_innings: null, innings_per_side: 2, days: 4 } }),
  "a tie with a super over": () => playedMatch({ dice: 18, superOver: true, match: about }),
  "a tie, and who goes through": () => playedMatch({ dice: 18, match: { ...about, through: { team_ids: ["t2"], cup: false } } }),
  "an abandoned match": () => playedMatch({ dice: 5, stop: { innings: 1, balls: 20 }, match: { ...about, status: "abandoned" } }),
  "a match being played": () => playedMatch({ dice: 5, stop: { innings: 0, balls: 27 }, match: { ...about, status: "live" } }),
  "names of forty letters": () => playedMatch({ dice: 8, names: [long("Home"), long("Away")], match: about }),
  "twenty batters": () => playedMatch({ dice: 9, players: 20, match: { ...about, overs_per_innings: null, innings_per_side: 2, match_format: "Test", days: 5 } }),
  "a match entered by its totals": () => playedMatch({ dice: 5, noLog: true, match: about }),
  "a match nobody said more of": () => playedMatch({ dice: 5 }),
  "names in other scripts": () => playedMatch({ dice: 3, players: 7, names: [["इशान वर्मा", "ક્રિષ્ના પટેલ", "கார்த்திக் சுப்பிரமணியம்"], ["Ravi 🏏", "Zoë D'Souza"]], match: { ...about, overs_per_innings: 6 } }),
  "a match without a ball": () => playedMatch({ stop: { innings: 0, balls: 0 }, match: { ...about, status: "scheduled" } }),
};

/** What stands in one place, its lines one after the other. */
function texts(pieces: readonly Piece[]): string[] {
  const rooms = new Map<Rect, string[]>();
  for (const p of pieces) rooms.set(p.room, [...(rooms.get(p.room) ?? []), p.words]);
  return [...rooms.values()].map((lines) => lines.join(" "));
}
const close = (text: string) => text.replace(/\s/g, "");
const cover = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

function onEachOther({ pieces }: Pdf): string[] {
  return pieces.flatMap((a, i) => pieces.slice(i + 1).filter((b) => a.page === b.page && cover(a, b)).map((b) => `${a.page}: ${a.words} / ${b.words}`));
}

/** How far down a page something is. */
const foot = ({ pieces }: Pdf, page: number) => Math.max(...pieces.filter((p) => p.page === page).map((p) => p.y + p.h));

describe.each(Object.entries(MATCHES))("the report of %s", (_, play) => {
  const match = play();
  const made = draw(match);

  it("keeps everything on its page and in its place, and nothing on something else", async () => {
    const pdf = await made;
    const out = (r: Rect) => r.x < PAGE.edge - 0.1 || r.x + r.w > PAGE.w - PAGE.edge + 0.1 || r.y < PAGE.edge - 1 || r.y + r.h > PAGE.h - PAGE.edge + 0.1;
    expect(pdf.pieces.filter(out)).toEqual([]);
    expect(pdf.shapes.filter(out)).toEqual([]);
    expect(pdf.pieces.filter((p) => p.x < p.room.x - 0.1 || p.x + p.w > p.room.x + p.room.w + 0.1)).toEqual([]);
    expect(onEachOther(pdf)).toEqual([]);
  });

  it("can be read: no small print, nothing cut, nothing that is not there", async () => {
    const { pieces } = await made;
    expect(Math.min(...pieces.map((p) => p.size))).toBeGreaterThanOrEqual(6.5);
    expect(pieces.map((p) => p.words).filter((w) => /…|undefined|null|NaN|\[object|Infinity/.test(w))).toEqual([]);
  });

  it("has every player in full, and each innings' score", async () => {
    const said = texts((await made).pieces).map(close);
    const innings = buildMatchReport(match, URL).innings.filter((i) => i.batters.length > 0);
    const wanted = innings.flatMap((i) => [i.score, ...[...i.batters, ...i.bowlers].map((p) => p.name), ...i.didNotBat]);
    expect(wanted.filter((w) => !said.some((s) => s.includes(close(w.replace("🏏", "")))))).toEqual([]);
  });

  it("leaves no page nearly half empty before the last", async () => {
    const pdf = await made;
    for (let page = 1; page < pdf.pages; page++) expect(foot(pdf, page)).toBeGreaterThan(PAGE.h * 0.55);
  });
});

async function said(match: Match, zone?: string) {
  const pdf = await draw(match, zone);
  return { ...pdf, texts: texts(pdf.pieces), first: texts(pdf.pieces.filter((p) => p.page === 1)) };
}
const t20 = (extra: Partial<Match> = {}) => playedMatch({ dice: 5, match: { ...about, ...extra } });

describe("a match report", () => {
  it("is short: a T20 in three pages with both scorecards on the second, six overs in two", async () => {
    const pdf = await said(t20());
    expect(pdf.pages).toBe(3);
    expect(pdf.pieces.filter((p) => p.words === "Bowling Harbour Kites" || p.words === "Bowling Mill Owls").map((p) => p.page)).toEqual([1, 1, 2, 2]);
    expect(pdf.bytes.length).toBeLessThan(150_000);
    expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await said(MATCHES["six overs with seven a side"]!())).pages).toBe(2);
  });

  it("tells the whole story on its first page", async () => {
    const { first } = await said(t20());
    expect(first).toEqual(expect.arrayContaining([
      "Harbour Kites vs Mill Owls", "Riverside Winter Cup · Riverside Cricket Club", "Mill Owls won the toss and chose to bowl", "openscorer.in/matches/950e8400-e29b-41d4-a716-446655440001",
      "Mill Owls won by 4 wickets", "Player of the match", "The run race", "Runs in each over", "Match information", "Official verification and sign-off",
    ]));
  });

  it("says days and times in the zone that was asked for", async () => {
    expect((await said(t20())).first).toContain("21 Jul 2026, 00:15 · Riverside Oval · T20 · 20 overs");
    expect((await said(t20(), "UTC")).first).toContain("20 Jul 2026, 18:45 · Riverside Oval · T20 · 20 overs");
  });

  it("is called by its sides and its day, in letters any phone can save", async () => {
    expect((await draw(t20(), "UTC")).name).toBe("Harbour Kites v Mill Owls, 20 Jul 2026.pdf");
    const odd = { team1: { id: "t1", name: 'Kites / "A"' }, team2: { id: "t2", name: "Owls: 2nd*" }, scheduled_at: null };
    expect((await draw(t20(odd))).name).toBe("Kites A v Owls 2nd.pdf");
  });

  it("says the sides' names as they are now, and once what else the match is called", async () => {
    const pdf = await said(t20({ title: "Semi-final 1: Harbour Kites vs The Old Mill" }));
    expect(pdf.first).toEqual(expect.arrayContaining(["Harbour Kites vs Mill Owls", "Semi-final 1 · Riverside Winter Cup · Riverside Cricket Club"]));
    expect(pdf.texts.join("\n")).not.toMatch(/The Old Mill| v /);
    const sides = { team1: about.team1, team2: about.team2 };
    expect(ownWords({ ...sides, title: "Harbour Kites vs Mill Owls" })).toBe("");
    expect(ownWords({ ...sides, title: "Harbour Kites vs Mill Owls (Round 2)" })).toBe("Round 2");
    expect(ownWords({ ...sides, title: "Sunday tennis ball" })).toBe("Sunday tennis ball");
  });

  it("is one page that says so when no ball was bowled", async () => {
    const pdf = await said(MATCHES["a match without a ball"]!());
    expect(pdf.pages).toBe(1);
    expect(pdf.first).toContain("Not started yet · No ball bowled");
    expect(pdf.first).not.toContain("0/0 0.0 ov");
    const off = await said({ ...t20(), innings: [], status: "abandoned", result_type: "abandoned", winning_team_id: null, result_description: null });
    expect(off.pages).toBe(1);
    expect(off.first).toContain("Match abandoned · No ball bowled");
  });
});

describe("in a match report", () => {
  it("the captain and the keeper are marked, whether they batted or not", async () => {
    const { texts: all } = await said(t20());
    expect(all).toEqual(expect.arrayContaining(["Home Three (c)", "Home Five (wk)", "Away Three (c)", "Away Five (wk)"]));
    const early = await said(playedMatch({ dice: 5, stop: { innings: 0, balls: 3 }, match: { ...about, status: "live" } }));
    expect(early.texts.find((t) => t.startsWith("Yet to bat Home"))).toMatch(/Home Three \(c\), Home Four, Home Five \(wk\),/);
  });

  it("a batter who retired and came back has one row, and runs nobody hit are counted", async () => {
    const { texts: all } = await said(playedMatch({
      dice: 5, match: about,
      begin: [{ is_wicket: true, dismissal_type: "bowled" }, {}, { runs_scored: 1 }, { is_wicket: true, dismissal_type: "retired_hurt", bowler_id: null },
        { extras: 3, extra_type: "bonus", bowler_id: null }, { extras: 5, extra_type: "penalty", bowler_id: null }],
    }));
    expect(all.filter((t) => t === "Home Two")).toHaveLength(2); // among the three best too
    expect(all.find((t) => t.startsWith("Extras"))).toMatch(/p 5, bonus 3\)$/);
    expect(all).toContain("1-0 H One 0.1 ov");
  });

  it("two innings a side have their scores one way everywhere, and both innings in charts where there is room", async () => {
    const test = await said(MATCHES["a Test"]!());
    expect(test.first).toEqual(expect.arrayContaining(["213 & 306", "299 & 162"]));
    expect(test.texts).toEqual(expect.arrayContaining(["213 35.0 ov", "HK 1st innings 213", "MOW 1st innings 299"]));
    expect(test.texts.filter((t) => /\d\/10\b/.test(t))).toEqual([]);
    const later = (all: string[]) => all.filter((t) => /^(HK|MOW) 2nd innings \d/.test(t)).sort();
    expect([test.pages, later(test.texts)]).toEqual([3, []]);
    expect(later((await said(MATCHES["twenty batters"]!())).texts)).toEqual(["HK 2nd innings 442", "MOW 2nd innings 507/11"]);
  });

  it("a match being played says where it stood and when", async () => {
    const { first } = await said(playedMatch({ dice: 5, stop: { innings: 1, balls: 47 }, match: { ...about, status: "live" } }));
    expect(first).toContain("In progress at 19:30 on 20 Jul 2026");
    expect(first).toContain("Mill Owls need 93 runs from 73 balls");
    expect(first).not.toContain("Player of the match");
  });

  it("a tie says who goes through, and a super over comes after the innings", async () => {
    expect((await said(MATCHES["a tie, and who goes through"]!())).first).toContain("Match tied. Mill Owls go through");
    const { texts: all } = await said(MATCHES["a tie with a super over"]!());
    expect(all.filter((t) => /^(1st|2nd) innings$|^Super over/.test(t))).toHaveLength(4);
  });

  it("a side is all out when it has no more batters, and only then", async () => {
    const totals = (all: string[]) => all.filter((t) => t.startsWith("Total "));
    // Seven a side: six wickets are all of them.
    const seven = playedMatch({ dice: 20, players: 7, match: { overs_per_innings: 20 } });
    expect(seven.innings![0]!.total_wickets).toBe(6);
    expect(totals((await said(seven)).texts)[0]).toMatch(/^Total all out, /);
    expect(totals((await said(t20())).texts)).toEqual(["Total 7 wkts, 20.0 ov", "Total 6 wkts, 19.4 ov"]);
  });

  it("the match's number stands once", async () => {
    expect((await said(t20())).texts.filter((t) => /950e8400/i.test(t) && !t.startsWith("openscorer.in"))).toEqual(["#950e8400"]);
  });

  it("captains, umpire and scorer sign in a tournament, when the match is over", async () => {
    const signed = async (match: Match) => (await said(match)).texts.includes("Official verification and sign-off");
    expect(await signed(t20())).toBe(true);
    expect(await signed(t20({ tournament: null }))).toBe(false);
    expect(await signed(t20({ status: "live", result_description: null, winning_team_id: null }))).toBe(false);
  });
});
