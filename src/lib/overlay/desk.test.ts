// @vitest-environment node
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";
import {
  DEMO_BREAK_STATE,
  DEMO_FIRST_INNINGS_STATE,
  DEMO_MATCH_DETAILS,
  DEMO_MATCH_STATE,
  DEMO_PRE_STATE,
  DEMO_RESULT_MATCH,
  DEMO_RESULT_STATE,
  DEMO_SNAPSHOTS,
} from "~/app/overlay/[matchId]/demo-data";
import {
  cardGraphic,
  strapGraphic,
  viewGraphic,
  VIEWS,
} from "~/components/overlay/graphics";
import { playerInSlot } from "~/components/overlay/packages/shared/facts";
import type {
  LiveMatchState,
  LowerThirdStrapType,
  PresentationCardType,
} from "~/components/overlay/types";
import type { Match } from "~/lib/match-types";
import {
  applyOverlayPatch,
  overlayPatchOf,
  sceneAt,
  sceneOf,
  strapOnAir,
  type OverlayStateDoc,
  type StingKind,
} from "~/lib/overlay-state";
import {
  DESK,
  deskOf,
  FULL_MS,
  LINE_MS,
  onAir,
  TEST_SAYS,
  TEST_SECONDS,
  testLine,
  type DeskKey,
  type DeskNow,
} from "./desk";

type Doc = OverlayStateDoc | null;

/** The server's clock, which is all that counts here. */
const AT = 1_000_000;
const after = (
  doc: Doc,
  command: Parameters<typeof overlayPatchOf>[0],
  at = AT,
): OverlayStateDoc =>
  applyOverlayPatch(doc, overlayPatchOf(command, at)!, "x", at);

const SPONSORS = [
  { id: "a", name: "Bay Print" },
  { id: "b", name: "Corner Dairy" },
];
/** A stream with its sponsors, and nothing else on it. */
const START = after(null, { type: "SET_SPONSORS", sponsors: SPONSORS });

/** The tournament's tables, with whoever was out last among the players too. */
const TABLES = {
  ...DEMO_SNAPSHOTS,
  series: {
    ...DEMO_SNAPSHOTS.series,
    [playerInSlot(DEMO_MATCH_STATE, "last_out").id!]: { matches: 5, runs: 88 },
  },
};

/** The hours of a match, one after the other. */
const HOURS: { live: LiveMatchState; match: Match }[] = [
  { live: DEMO_PRE_STATE, match: DEMO_MATCH_DETAILS },
  { live: DEMO_FIRST_INNINGS_STATE, match: DEMO_MATCH_DETAILS },
  { live: DEMO_BREAK_STATE, match: DEMO_MATCH_DETAILS },
  {
    live: { ...DEMO_MATCH_STATE, striker_runs: 52, powerplay: { end_over: 20 } as never },
    match: DEMO_MATCH_DETAILS,
  },
  { live: DEMO_RESULT_STATE, match: DEMO_RESULT_MATCH },
];

const keysOf = (at: DeskNow) =>
  deskOf(at).flatMap((g) => g.parts.flatMap((p) => p.keys));
const key = (id: string, at: DeskNow) => keysOf(at).find((k) => k.id === id)!;
const ALL = DESK.flatMap((g) => g.parts.flatMap((p) => p.entries));

/** The hour at which a thing can be shown. */
function hourOf(id: string, doc: Doc = START): DeskNow {
  const hour = HOURS.map((h) => ({ ...h, doc, now: AT, tables: TABLES }))
    .find((h) => key(id, h).why === null);
  if (!hour) throw new Error(`${id} is never offered`);
  return hour;
}

/** What the stream draws for it, and how large. */
function drawn({ doc, now, live, match, tables }: DeskNow) {
  const scene = sceneAt(sceneOf({}, doc?.scene), now);
  const base = { state: live!, match, snapshots: tables } as never;
  const innings = match?.innings ?? [];
  const picked =
    cardGraphic(scene.card, base, innings) ??
    viewGraphic(scene.view, base, innings, scene.sponsors);
  if (picked?.size === "full") return "full";
  return (strapGraphic(strapOnAir(doc, now), base) ?? picked)?.size ?? null;
}

describe("the list of what can be put up by hand", () => {
  it("has every graphic there is, once", () => {
    const puts = ALL.flatMap((e) => e.puts);
    expect(puts.filter((p, i) => puts.indexOf(p) !== i)).toEqual([]);
    const cards: Record<PresentationCardType, boolean> = {
      none: false, toss: true, playing_xi: true, scorecard: true,
      partnership: true, result: true, over_summary: true,
    };
    const lines: Record<LowerThirdStrapType, boolean> = {
      none: false, batsman: true, bowler: true, partnership: true, target: true,
      powerplay: true, drinks: true, timeout: true, rain_delay: true,
      innings_break: true, last_wicket: true, win_predictor: true,
      commentary: true, over_end: true,
      // Somebody's own words, and two that only come by themselves.
      custom: false, message: false, new_batter: false, new_bowler: false,
    };
    const moments: Record<StingKind, boolean> = {
      four: true, six: true, wicket: true, milestone: true, free_hit: true,
    };
    const offered = (layer: string, all: Record<string, boolean>) =>
      Object.keys(all).filter((id) => all[id]).map((id) => `${layer}:${id}`);
    expect([...puts].sort()).toEqual(
      [
        ...VIEWS.map((v) => `view:${v.id}`),
        ...offered("card", cards),
        ...offered("strap", lines),
        ...offered("sting", moments),
      ].sort(),
    );
  });

  it("calls no two things the same", () => {
    const keys = keysOf(hourOf("scorecard"));
    for (const of of [
      keys.map((k) => k.id),
      keys.map((k) => k.name),
      keys.flatMap((k) => k.shortcut ?? []),
    ]) expect(of.filter((v, i) => of.indexOf(v) !== i)).toEqual([]);
  });

  it("shows what it says, as large as it says, and takes it off again", () => {
    for (const { id } of ALL) {
      const at = hourOf(id);
      const { kind, name, show } = key(id, at);
      const up = { ...at, doc: after(START, show()) };
      if (kind === "moment") {
        expect(up.doc.cue?.kind, id).toBe(show().stingType);
        continue;
      }
      expect(onAir(up).map((o) => o.name), id).toEqual([name]);
      expect(drawn(up), id).toBe(kind === "full" ? "full" : "third");
      const { hide } = key(id, up);
      expect(hide, id).not.toBeNull();
      const off = { ...up, doc: after(up.doc, hide!) };
      expect(onAir(off), id).toEqual([]);
      expect(drawn(off), id).toBeNull();
      expect(keysOf(up).filter((k) => k.hide).map((k) => k.id), id).toEqual([id]);
    }
  });

  it("knows the same thing by the names an older app and a Stream Deck have for it", () => {
    const old = {
      "view:16": { type: "SET_BROADCAST_VIEW", broadcastView: "16" },
      "strap:batsman": { type: "SHOW_STRAP", strap: { id: "s", type: "batsman", title: "" } },
      "card:partnership": { type: "SHOW_CARD", card: "partnership" },
      "strap:partnership": { type: "SHOW_STRAP", strap: { id: "s", type: "partnership", title: "" } },
      "strap:win_predictor": { type: "SHOW_STRAP", strap: { id: "s", type: "win_predictor", title: "" } },
      "view:15": { type: "SET_BROADCAST_VIEW", broadcastView: "15" },
    } as const;
    const is = {
      "view:16": "batsman", "strap:batsman": "batsman",
      "card:partnership": "partnership", "strap:partnership": "partnership",
      "strap:win_predictor": "win_predictor", "view:15": "drinks",
    } as const;
    for (const put of Object.keys(old) as (keyof typeof old)[]) {
      const at = hourOf(is[put]);
      const up = { ...at, doc: after(START, old[put]) };
      expect(keysOf(up).filter((k) => k.hide).map((k) => k.id), put).toEqual([is[put]]);
      expect(onAir({ ...up, doc: after(up.doc, key(is[put], up).hide!) }), put).toEqual([]);
    }
  });
});

describe("how long it is there", () => {
  const lasts = (id: string, ms?: number | null) => {
    const at = hourOf(id);
    const doc = after(START, key(id, at).show(ms));
    return onAir({ ...at, doc })[0]!.ends;
  };

  it("is long enough to read it, and it goes by itself", () => {
    expect([FULL_MS, LINE_MS]).toEqual([20_000, 8_000]);
    for (const id of ["scorecard", "points_table", "partnership"]) expect(lasts(id), id).toBe(AT + FULL_MS);
    for (const id of ["batsman", "career_bowler", "target"]) expect(lasts(id), id).toBe(AT + LINE_MS);
    const at = hourOf("bowler");
    const doc = after(START, key("bowler", at).show());
    expect(onAir({ ...at, doc, now: AT + LINE_MS - 1 })).toHaveLength(1);
    expect(onAir({ ...at, doc, now: AT + LINE_MS })).toEqual([]);
    expect(key("bowler", { ...at, doc, now: AT + LINE_MS }).hide).toBeNull();
  });

  it("is until somebody takes it off where that was asked for", () => {
    for (const { id } of ALL) if (key(id, hourOf(id)).kind !== "moment") expect(lasts(id, null), id).toBeNull();
  });

  it("is what somebody chose", () => {
    expect(lasts("scorecard", 45_000)).toBe(AT + 45_000);
    expect(lasts("target", 12_000)).toBe(AT + 12_000);
  });

  it("has no end for a break, which has none either", () => {
    for (const id of ["drinks", "rain_delay", "timeout"]) {
      expect(lasts(id), id).toBeNull();
      expect(key(id, hourOf(id)).stays, id).toBe(true);
    }
    expect(ALL.filter((e) => e.stays)).toHaveLength(3);
  });
});

describe("the latest tap", () => {
  const show = (doc: Doc, id: string) => after(doc, key(id, hourOf(id)).show(null));
  /** In the chase. */
  const live: DeskNow = { ...HOURS[3]!, doc: START, now: AT, tables: TABLES };
  const names = (doc: Doc) => onAir({ ...live, doc }).map((o) => o.name);

  it("is what one sees: a line takes off the full card it would lie under", () => {
    for (const under of ["scorecard", "summary"]) for (const line of ["target", "bowler", "drinks"]) {
      const doc = show(show(START, under), line);
      expect(names(doc), `${line} over ${under}`).toEqual([key(line, live).name]);
      expect(drawn({ ...live, doc })).toBe("third");
    }
  });

  it("and the line that was there, whichever way that came", () => {
    for (const [first, then] of [["drinks", "career_batsman"], ["career_batsman", "drinks"], ["target", "bowler"], ["bowler", "target"]] as const)
      expect(names(show(show(START, first), then)), `${then} after ${first}`).toEqual([key(then, live).name]);
  });

  it("a full card leaves a break's line there: it is back after the card", () => {
    const doc = show(show(START, "rain_delay"), "scorecard");
    expect(names(doc)).toEqual(["Scorecard", "Rain has stopped play"]);
    expect(drawn({ ...live, doc })).toBe("full");
    expect(names(after(doc, key("scorecard", { ...live, doc }).hide!))).toEqual(["Rain has stopped play"]);
  });
});

describe("why something cannot be shown now", () => {
  const why = (at: DeskNow) =>
    keysOf(at).filter((k) => k.why).map((k) => [k.name, k.why]);
  const unpicked = (team: Match["team1"]): Match["team1"] => ({
    ...team,
    team_players: team.team_players?.map((p) => ({ ...p, is_playing_xi: null })),
  });
  /** Nothing has happened yet, not even the toss, in a match of no tournament. */
  const start: DeskNow = {
    doc: null,
    now: AT,
    live: { ...DEMO_PRE_STATE, toss_winner_team_id: null, striker_runs: null, last_ball_commentary: null },
    match: {
      ...DEMO_MATCH_DETAILS,
      tournament: null,
      team1: unpicked(DEMO_MATCH_DETAILS.team1),
      team2: unpicked(DEMO_MATCH_DETAILS.team2),
    },
  };

  it("is said of everything before the match", () => {
    expect(why(start)).toEqual([
      ["Batter on strike", "Nobody is on strike"],
      ["Other batter", "Nobody is at the other end"],
      ["Bowler", "Nobody is bowling now"],
      ["Last one out", "No wicket has fallen yet"],
      ["Batter on strike, career", "Nobody is on strike"],
      ["Other batter, career", "Nobody is at the other end"],
      ["Bowler, career", "Nobody is bowling now"],
      ["Last one out, career", "No wicket has fallen yet"],
      ["Batter on strike, this tournament", "Nobody is on strike"],
      ["Other batter, this tournament", "Nobody is at the other end"],
      ["Bowler, this tournament", "Nobody is bowling now"],
      ["Last one out, this tournament", "No wicket has fallen yet"],
      ["Scorecard", "The match has not started"],
      ["Batting, 1st innings", "The match has not started"],
      ["Bowling, 1st innings", "The match has not started"],
      ["Batting, 2nd innings", "No 2nd innings yet"],
      ["Bowling, 2nd innings", "No 2nd innings yet"],
      ["Fall of wickets", "No wicket has fallen yet"],
      ["Partnership", "No pair is batting now"],
      ["This over", "No ball in this over yet"],
      ["Both innings", "The match has not started"],
      ["Toss", "No toss yet"],
      ["Both teams", "No players are picked yet"],
      ["Team 1", "No players are picked yet"],
      ["Team 2", "No players are picked yet"],
      ["Runs needed", "Nobody is chasing now"],
      ["Win predictor", "No estimate at this point"],
      ["Powerplay", "No powerplay now"],
      ["The scorer's note", "None on the last ball"],
      ["Result", "There is no result yet"],
      ["Player of the match", "Nobody is chosen yet"],
      ["Runs per over", "Once an over is bowled"],
      ["Worm", "Once an over is bowled"],
      ["Run rates", "Once an over is bowled"],
      ["At this stage", "Once the 2nd innings starts"],
      ["Wagon wheel", "Nobody on strike has runs yet"],
      ["Points table", "This match is in no tournament"],
      ["Most runs", "This match is in no tournament"],
      ["Most wickets", "This match is in no tournament"],
      ["Next match", "This match is in no tournament"],
      ["Innings break", "The 1st innings is not over yet"],
      ["Fifty or hundred", "Nobody on strike has fifty runs"],
      ["Our sponsors", "No logos on the stream"],
    ]);
  });

  it("is one thing while nothing at all is known of the match", () => {
    const said = why({ ...start, live: null });
    expect(said.filter(([, w]) => w !== "The match has not started")).toEqual([
      ["Fifty or hundred", "Nobody on strike has fifty runs"],
    ]);
    // Four, six, wicket and a free hit play over any picture.
    expect(keysOf({ ...start, live: null }).filter((k) => !k.why).map((k) => k.name)).toEqual(["Four", "Six", "Wicket", "Free hit"]);
  });

  it("is none for both sides at one stage from the chase's first ball on, after the match too", () => {
    const why = (live: LiveMatchState) => key("comparison", { ...start, live }).why;
    expect(HOURS.map((h) => why(h.live))).toEqual(["Once the 2nd innings starts", "Once the 2nd innings starts", "Once the 2nd innings starts", null, null]);
    expect(why({ ...DEMO_MATCH_STATE, total_balls: 0 })).toBe("Once the 2nd innings starts");
    // A super over comes after both.
    expect(why({ ...DEMO_MATCH_STATE, innings_number: 3, total_balls: 0 })).toBeNull();
  });

  it("has room in one line of the narrowest key of the control room, and so has every label", () => {
    const paper = new PDFDocument().font("src/lib/pdf/fonts/Urbanist_500Medium.ttf");
    const tooLong = (texts: (string | null | undefined)[], px: number, room: number) =>
      [...new Set(texts)].filter((text) => text && paper.fontSize(px).widthOfString(text) > room);
    // 180 px (`by-hand.tsx`), less its edges; beside a label stand the drawing and perhaps a letter.
    const inside = 180 - 18;
    const said = HOURS.flatMap((h) => keysOf({ ...start, ...h, tables: {} }).map((k) => k.why));
    expect(tooLong([...ALL.map((e) => e.why), ...said], 12, inside)).toEqual([]);
    expect(tooLong(ALL.map((e) => e.label), 14, inside - 24)).toEqual([]);
    expect(tooLong(ALL.map((e) => e.shortcut && e.label), 14, inside - 24 - 14)).toEqual([]);
  });

  it("is said of a tournament's tables only once they are known to be empty", () => {
    const at: DeskNow = { ...start, live: DEMO_MATCH_STATE, match: DEMO_MATCH_DETAILS };
    const of = (tables: DeskNow["tables"], doc: Doc = null) =>
      ["points_table", "leaders", "most_wickets", "next_match", "series_batsman"].map((id) => key(id, { ...at, doc, tables }).why);
    // Only the stream has read them.
    expect(of(undefined)).toEqual([null, null, null, null, null]);
    expect(of(DEMO_SNAPSHOTS)).toEqual([null, null, null, null, null]);
    expect(of({})).toEqual(["Nothing in the table yet", "No tournament runs yet", "No tournament wickets yet", "No other match is planned", "No figures there yet"]);
    // Or a control room has sent them.
    expect(of({}, after(null, { type: "SET_SNAPSHOTS", snapshots: DEMO_SNAPSHOTS }))).toEqual([null, null, null, null, null]);
    // Batting in the tournament, but nobody is at the crease now.
    expect(key("series_batsman", { ...at, live: DEMO_BREAK_STATE, tables: undefined }).why).toBe("Nobody is on strike");
    const nobody = { ...at, match: { ...DEMO_MATCH_DETAILS, tournament: null, tournament_id: null }, tables: undefined };
    expect(key("series_batsman", nobody).why).toBe("This match is in no tournament");
  });

  it("ends as soon as there is something", () => {
    const now = (live: Partial<LiveMatchState>) =>
      keysOf({ ...start, live: { ...start.live!, ...live } }).filter((k) => !k.why && k.kind === "line").map((k) => k.id);
    const always = ["drinks", "rain_delay", "timeout"];
    expect(now({})).toEqual(always);
    expect(now({ striker_name: "Asha Rao" })).toEqual(["batsman", ...always]);
    // Nobody at the other end yet, after a wicket.
    expect(now({ striker_name: "Asha Rao", partnership_runs: 0 })).toEqual(["batsman", ...always]);
    // A target set at the break: nobody chases it yet.
    expect(now({ target_runs: 151 })).toEqual(always);
    expect(now({ target_runs: 151, runs_needed: 151 })).toEqual(["target", ...always]);
  });
});

describe("whom it is about", () => {
  it("is said where a key does not say it", () => {
    const at: DeskNow = { doc: null, now: AT, live: DEMO_MATCH_STATE, match: DEMO_MATCH_DETAILS };
    const who = (id: string) => key(id, at).who;
    expect([who("batsman"), who("career_batsman")]).toEqual([DEMO_MATCH_STATE.striker_name, DEMO_MATCH_STATE.striker_name]);
    expect([who("non_striker"), who("bowler"), who("last_wicket")]).toEqual([
      DEMO_MATCH_STATE.non_striker_name, DEMO_MATCH_STATE.current_bowler_name, DEMO_MATCH_STATE.last_wicket!.name,
    ]);
    expect([who("team_1"), who("team_2")]).toEqual(["Riverside Rangers", "Harbour Hawks"]);
    expect(who("scorecard")).toBeNull();
  });
});

describe("what is up", () => {
  const at: DeskNow = { doc: null, now: AT, live: DEMO_MATCH_STATE, match: DEMO_MATCH_DETAILS };
  const names = (...commands: Parameters<typeof overlayPatchOf>[0][]) =>
    onAir({ ...at, doc: commands.reduce<Doc>((d, c) => after(d, c), null) }).map((o) => [o.name, o.words]);

  it("is somebody's own words too, and what only comes by itself", () => {
    const line = (type: LowerThirdStrapType, title: string) => ({ type: "SHOW_STRAP", strap: { id: "s", type, title } }) as const;
    expect(names(line("custom", "Play resumes at 3:30"))).toEqual([["Your own words", "Play resumes at 3:30"]]);
    expect(names(line("message", "Tea is served"))).toEqual([["Your own words", "Tea is served"]]);
    expect(names(line("new_batter", "Asha Rao"))).toEqual([["New batter", "Asha Rao"]]);
  });

  it("is also what came by itself, on a page that draws the stream", () => {
    const strap = { id: "a", type: "new_batter", title: "Asha Rao" } as const;
    const nothing = { card: "none", view: null, strap: null } as const;
    const rows = (doc: Doc, seen: Parameters<typeof onAir>[1]) => onAir({ ...at, doc }, seen).map(({ name, byItself, ends }) => [name, byItself, ends]);
    expect(rows(null, nothing)).toEqual([]);
    expect(rows(null, { ...nothing, strap })).toEqual([["New batter", true, null]]);
    expect(rows(null, { ...nothing, view: "21" })).toEqual([["Runs per over", true, null]]);
    expect(onAir(at, { ...nothing, card: "result" })[0]!.hide).toEqual({ type: "HIDE_CARD" });
    // Put up by hand it is there once, with the time it goes.
    const doc = after(null, key("runs_per_over", at).show());
    expect(rows(doc, { ...nothing, view: "21" })).toEqual([["Runs per over", false, AT + FULL_MS]]);
    expect(rows(doc, { ...nothing, view: "22" })).toEqual([["Worm", true, null], ["Runs per over", false, AT + FULL_MS]]);
  });

  it("says when it has nothing to show just now", () => {
    const over = after(null, { type: "SHOW_CARD", card: "over_summary" });
    const why = (live: Partial<LiveMatchState>) => onAir({ ...at, doc: over, live: { ...DEMO_MATCH_STATE, ...live } })[0]!.why;
    expect([why({}), why({ this_over_balls: null })]).toEqual([null, "No ball in this over yet"]);
  });
});

/** So that a key can be written on one, at 320 px and in the largest letters. */
it("keeps to words that fit a key", () => {
  const long = keysOf(hourOf("scorecard")).filter((k: DeskKey) => k.label.length > 21 || k.label.split(" ").some((w) => w.length > 11));
  expect(long.map((k) => k.label)).toEqual([]);
});

it("a test stays for a minute, long enough to open the other app", () => {
  const doc = after(null, testLine(), 5_000);
  expect(TEST_SECONDS).toBe(60);
  expect(strapOnAir(doc, 5_000 + 59_000)).toMatchObject({ badge: "Test", title: TEST_SAYS });
  expect(strapOnAir(doc, 5_000 + 60_000)).toBeNull();
});
