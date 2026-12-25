import { describe, expect, it } from "vitest";
import { inWords, keysOf, onPicture } from "../../../mobile/src/streams/remote-words";
import { showNotice, switchThem } from "../../../mobile/src/streams/on-air";
import { DEMO_BREAK_STATE, DEMO_MATCH_DETAILS, DEMO_MATCH_STATE, DEMO_PRE_STATE, DEMO_RESULT_STATE } from "~/app/overlay/[matchId]/demo-data";
import { applyOverlayPatch, overlayPatchOf, type OverlayStateDoc } from "~/lib/overlay-state";

type Doc = OverlayStateDoc | null;
type Command = Parameters<typeof overlayPatchOf>[0];

/** The server's clock, which is all that counts here. */
const AT = 1_000_000;
const after = (doc: Doc, command: Command, at = AT) => applyOverlayPatch(doc, overlayPatchOf(command, at)!, "x", at);
const line = (type: string, more = {}): Command => ({ type: "SHOW_STRAP", strap: { id: "s", type, title: "", durationMs: 8_000, ...more } as never });
const match = DEMO_MATCH_DETAILS;
const live = DEMO_MATCH_STATE;

const on = (doc: Doc, now = AT, state: typeof live | null = live) => onPicture(doc, now, state, match);
const titles = (doc: Doc, now = AT) => on(doc, now).map((o) => o.title);
const keys = (doc: Doc, state: typeof live | null = live, now = AT) => keysOf(doc, now, state, match).flatMap((g) => g.keys);
const key = (id: string, doc: Doc, state: typeof live | null = live, now = AT) => keys(doc, state, now).find((k) => k.id === id)!;

describe("what is on the picture now", () => {
  it("is only the score, until somebody shows something", () => {
    expect(on(null)).toEqual([]);
    expect(on(after(null, { type: "SET_THEME", theme: "light" }))).toEqual([]);
  });

  it("is a line for its seconds, by the server's clock", () => {
    const doc = after(null, line("batsman"));
    expect(titles(doc, AT + 7_999)).toEqual(["Batter on strike"]);
    expect(titles(doc, AT + 8_000)).toEqual([]);
    // A line of the site's without a time of its own has the same.
    expect(titles(after(null, line("batsman", { durationMs: undefined })), AT + 8_000)).toEqual([]);
    // Unlike what says that there is a break.
    expect(titles(after(null, showNotice("drinks")), AT + 3_600_000)).toEqual(["Drinks break"]);
  });

  it("begins with what matters most, and each thing goes without the others", () => {
    let doc: Doc = after(null, line("bowler"));
    doc = after(doc, { type: "SHOW_CARD", card: "scorecard" });
    doc = after(doc, { type: "SET_HOLD", hold: "card" });
    expect(titles(doc)).toEqual(["The stream holds the score", "Scorecard", "Bowler"]);
    expect(on(doc).map((o) => o.off)).toEqual(["Let it go on", "Take it off", "Take it off"]);
    for (const { title, command } of on(doc)) expect(titles(after(doc, command))).toEqual(titles(doc).filter((t) => t !== title));
  });

  it("is named as here, and what only the website shows as there", () => {
    expect(titles(after(null, line("target")))).toEqual(["Runs needed"]);
    expect(titles(after(null, line("win_predictor")))).toEqual(["Win predictor"]);
    expect(titles(after(null, line("innings_break")))).toEqual(["Innings break"]);
    expect(titles(after(null, { type: "SHOW_CARD", card: "partnership" }))).toEqual(["Partnership"]);
    const view = after(null, { type: "SET_BROADCAST_VIEW", broadcastView: "22" });
    expect(titles(view)).toEqual(["Another graphic"]);
    expect(titles(after(view, on(view)[0]!.command))).toEqual([]);
  });

  it("says somebody's own words", () => {
    expect(on(after(null, showNotice("custom", "Play resumes at 3:30")))).toMatchObject([{ title: "Your own words", note: '"Play resumes at 3:30"' }]);
    expect(on(after(null, line("message", { title: "Tea is served" })))).toMatchObject([{ title: "Your own words", note: '"Tea is served"' }]);
  });

  it("says when it goes, and when it has nothing to show for now", () => {
    expect(on(after(null, line("bowler")))[0]!.note).toBe("Goes by itself after a few seconds");
    const over = after(null, { type: "SHOW_CARD", card: "over_summary" });
    expect(on(over)[0]!.note).toBe("Stays until you take it off");
    // In the words of its key.
    expect(on(over, AT, { ...live, this_over_balls: null })[0]!.note).toBe("No ball in this over yet");
    expect(on(after(null, { type: "SHOW_CARD", card: "result" }))[0]!.note).toBe("There is no result yet");
    // That card is the website's, but not its reason.
    expect(on(after(null, { type: "SHOW_CARD", card: "partnership" }), AT, { ...live, non_striker_name: null })[0]!.note).toBe("No pair is batting now");
    expect(on(over, AT, null)[0]!.note).toBe("Stays until you take it off");
  });

  it("says what a held stream looks like", () => {
    const looks = (hold: "card" | "clean" | "black") => on(after(null, { type: "SET_HOLD", hold }))[0]!.note;
    expect(looks("card")).toBe('It says "Score being updated"');
    expect(looks("clean")).toBe("It shows no graphics at all");
    expect(looks("black")).toBe("The whole picture is black");
  });

  it("is told in one line, with all that is there", () => {
    const says = (doc: Doc) => inWords(on(doc), doc);
    expect(says(null)).toEqual({ title: "Only the score", note: "Fours, sixes and wickets come by themselves" });
    // Not where that is switched off.
    expect(says(after(null, switchThem(null, false)))).toEqual({ title: "Only the score", note: null });
    const card = after(null, { type: "SHOW_CARD", card: "toss" });
    expect(says(card)).toEqual({ title: "Toss", note: "Stays until you take it off" });
    expect(says(after(after(card, line("bowler")), { type: "SET_HOLD", hold: "card" }))).toEqual({ title: "The stream holds the score", note: 'It says "Score being updated". Also: Toss, Bowler' });
  });

  it("is not even the score where the website has hidden that", () => {
    const hidden = after(null, { type: "TOGGLE_BUG", visible: false });
    expect(on(hidden)).toMatchObject([{ title: "The score is hidden", off: "Show the score" }]);
    expect(titles(after(hidden, on(hidden)[0]!.command))).toEqual([]);
    // The website's graphics are drawn in its place, so they are gone with it.
    expect(titles(after(hidden, { type: "SET_BROADCAST_VIEW", broadcastView: "22" }))).toEqual(["The score is hidden"]);
  });
});

describe("the keys", () => {
  it("are grey before the match, and say why", () => {
    const start = { ...DEMO_PRE_STATE, toss_winner_team_id: null };
    const unpicked = { ...match, team1: { ...match.team1, team_players: [] }, team2: { ...match.team2, team_players: [] } };
    const grey = keysOf(null, AT, start, unpicked).slice(0, 2).map((g) => g.keys.map((k) => [k.label, k.look, k.note]));
    expect(grey).toEqual([
      [
        ["Batter on strike", "off", "Nobody is on strike"],
        ["Bowler", "off", "Nobody is bowling now"],
        ["Partnership", "off", "No pair is batting now"],
        ["Runs needed", "off", "Nobody is chasing now"],
        ["Last wicket", "off", "No wicket has fallen yet"],
      ],
      [
        ["Scorecard", "off", "The match has not started"],
        ["This over", "off", "No ball in this over yet"],
        ["Toss", "off", "No toss yet"],
        ["Teams", "off", "No players are picked yet"],
        ["Result", "off", "There is no result yet"],
      ],
    ]);
  });

  it("are grey while nothing at all is known of the match", () => {
    for (const k of keysOf(null, AT, null, match).slice(0, 2).flatMap((g) => g.keys)) expect([k.look, k.note], k.id).toEqual(["off", "The match has not started"]);
  });

  it("come with what they show", () => {
    const can = (state: typeof live) => keys(null, state).filter((k) => k.look === "go").map((k) => k.id);
    expect(can(DEMO_PRE_STATE)).toEqual(["toss", "playing_xi", "hold-score", "clear-graphics"]);
    expect(can(live)).toEqual(["batsman", "bowler", "partnership", "target", "last_wicket", "scorecard", "over_summary", "toss", "playing_xi", "hold-score", "clear-graphics"]);
    expect(can({ ...live, non_striker_name: null })).not.toContain("partnership");
    expect(can(DEMO_BREAK_STATE)).toContain("scorecard");
    expect(can(DEMO_BREAK_STATE)).not.toContain("batsman");
    expect(can(DEMO_RESULT_STATE)).toContain("result");
  });

  it("show it and take it off again", () => {
    for (const id of ["batsman", "bowler", "partnership", "target", "last_wicket", "scorecard", "over_summary", "toss", "playing_xi"]) {
      const doc = after(null, key(id, null).command());
      expect(titles(doc), id).toEqual([key(id, doc).label]);
      expect(key(id, doc), id).toMatchObject({ look: "on", note: "Tap to take it off" });
      expect(titles(after(doc, key(id, doc).command())), id).toEqual([]);
    }
  });

  it("let a line go after eight seconds, as the control room does", () => {
    const doc = after(null, key("last_wicket", null).command());
    expect(key("last_wicket", doc, live, AT + 7_999).look).toBe("on");
    expect(key("last_wicket", doc, live, AT + 8_000).look).toBe("go");
  });

  it("clear all of it, a held score too, and both say so", () => {
    const held = after(after(null, { type: "SHOW_CARD", card: "toss" }), key("hold-score", null).command());
    expect(key("hold-score", held)).toMatchObject({ look: "on", note: "Tap to let it go on" });
    const clear = after(held, key("clear-graphics", held).command());
    expect(titles(clear)).toEqual([]);
    expect(key("hold-score", clear)).toMatchObject({ look: "go", note: "While a mistake is put right" });
    // Or by its own key, and the rest stays.
    expect(titles(after(held, key("hold-score", held).command()))).toEqual(["Toss"]);
  });

  it("go through the logos, where there is more than one", () => {
    const logos = (n: number) => after(null, { type: "SET_SPONSORS", sponsors: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Shop ${i}` })) });
    expect(key("next-sponsor", null)).toMatchObject({ look: "off", note: "No logos on the stream" });
    expect(key("next-sponsor", logos(1))).toMatchObject({ look: "off", note: "There is only one" });
    const two = logos(2);
    expect(key("next-sponsor", two)).toMatchObject({ look: "go", note: null });
    expect(after(two, key("next-sponsor", two).command()).scene.sponsorIndex).toBe(1);
  });

  it("stay in their places, whatever happens", () => {
    const places = (doc: Doc, state: typeof live | null) => keysOf(doc, AT, state, match).map((g) => [g.title, ...g.keys.map((k) => k.id)]);
    const all = places(null, null);
    expect(places(after(null, { type: "SET_HOLD", hold: "card" }), live)).toEqual(all);
    expect(places(null, DEMO_RESULT_STATE)).toEqual(all);
  });
});
