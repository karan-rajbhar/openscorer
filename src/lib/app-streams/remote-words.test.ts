import { describe, expect, it } from "vitest";
import { groupsOf, handful, inWords, onPicture, others, secondsLeft, type RemoteKey } from "../../../mobile/src/streams/remote-words";
import { AT_THE_GROUND, leftOn, showNotice } from "../../../mobile/src/streams/on-air";
import { DEMO_BREAK_STATE, DEMO_MATCH_DETAILS, DEMO_MATCH_STATE, DEMO_PRE_STATE, DEMO_RESULT_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { LiveMatchState } from "~/components/overlay/types";
import { OVERLAY_THEMES } from "~/components/overlay/overlay-themes";
import { switchThem } from "~/lib/overlay/choices";
import { DESK } from "~/lib/overlay/desk";
import { applyOverlayPatch, overlayPatchOf, type OverlayStateDoc } from "~/lib/overlay-state";

type Doc = OverlayStateDoc | null;
type Command = Parameters<typeof overlayPatchOf>[0];

/** The server's clock, which is all that counts here. */
const AT = 1_000_000;
const after = (doc: Doc, command: Command, at = AT) => applyOverlayPatch(doc, overlayPatchOf(command, at)!, "x", at);
const line = (type: string, more = {}): Command => ({ type: "SHOW_STRAP", strap: { id: "s", type, title: "", durationMs: 8_000, ...more } as never });
const match = DEMO_MATCH_DETAILS;
const live = DEMO_MATCH_STATE;

const at = (doc: Doc, now = AT, state: LiveMatchState | null = live) => ({ doc, now, live: state, match });
const on = (doc: Doc, now = AT, state: LiveMatchState | null = live) => onPicture(at(doc, now, state));
const titles = (doc: Doc, now = AT) => on(doc, now).map((o) => o.title);
const keys = (doc: Doc, state: LiveMatchState | null = live, now = AT) => groupsOf(at(doc, now, state)).flatMap((g) => g.parts.flatMap((p) => p.keys));
const key = (id: string, doc: Doc, state: LiveMatchState | null = live, now = AT) => keys(doc, state, now).find((k) => k.id === id)!;
/** One tap, or a finger that stays on it. */
const tap = (id: string, doc: Doc = null, stay = false) => after(doc, key(id, doc).command(stay));
const hold = (id: string, doc: Doc = null) => after(doc, key(id, doc).hold!());

describe("what is on the picture now", () => {
  it("is only the score, until somebody shows something", () => {
    expect(on(null)).toEqual([]);
    expect(on(after(null, { type: "SET_THEME", theme: OVERLAY_THEMES[1]!.id }))).toEqual([]);
  });

  it("is a line for its seconds, by the server's clock", () => {
    const doc = after(null, line("batsman"));
    expect(titles(doc, AT + 7_999)).toEqual(["Batter on strike"]);
    expect(titles(doc, AT + 8_000)).toEqual([]);
    // One of an older app without a time of its own has the same.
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

  it("is called what its key is called, whoever put it up", () => {
    expect(titles(after(null, line("target")))).toEqual(["Runs needed"]);
    expect(titles(after(null, { type: "SHOW_CARD", card: "partnership" }))).toEqual(["Partnership"]);
    expect(titles(after(null, { type: "SET_BROADCAST_VIEW", broadcastView: "22" }))).toEqual(["Worm"]);
    // Three keys say "Bowler": here nothing beside it says which.
    expect(titles(tap("career_bowler"))).toEqual(["Bowler, career"]);
  });

  it("says somebody's own words", () => {
    expect(on(after(null, showNotice("custom", "Play resumes at 3:30")))).toMatchObject([{ title: "Your own words", note: '"Play resumes at 3:30"' }]);
    expect(on(after(null, line("message", { title: "Tea is served" })))).toMatchObject([{ title: "Your own words", note: '"Tea is served"' }]);
  });

  it("says when it goes, and when it has nothing to show for now", () => {
    expect(on(tap("bowler"))[0]).toMatchObject({ note: "Goes by itself", ends: AT + 8_000 });
    expect(on(tap("scorecard"))[0]).toMatchObject({ note: "Goes by itself", ends: AT + 20_000 });
    const over = after(null, { type: "SHOW_CARD", card: "over_summary" });
    expect(on(over)[0]).toMatchObject({ note: "Stays until you take it off", ends: null });
    // In the words of its key.
    expect(on(over, AT, { ...live, this_over_balls: null })[0]!.note).toBe("No ball in this over yet");
    expect(on(after(null, { type: "SHOW_CARD", card: "result" }))[0]!.note).toBe("There is no result yet");
    expect(on(over, AT, null)[0]!.note).toBe("Stays until you take it off");
  });

  it("counts down to the moment it goes", () => {
    const left = (ms: number) => secondsLeft(AT + 20_000, AT + ms);
    expect([left(0), left(1), left(19_000), left(19_001), left(20_000)]).toEqual(["20 s", "20 s", "1 s", "1 s", null]);
    expect(secondsLeft(null, AT)).toBeNull();
  });

  it("says what a held stream looks like", () => {
    const looks = (hold: "card" | "clean" | "black") => on(after(null, { type: "SET_HOLD", hold }))[0]!.note;
    expect(looks("card")).toBe('It says "Score being updated"');
    expect(looks("clean")).toBe("It shows no graphics at all");
    expect(looks("black")).toBe("The whole picture is black");
  });

  it("is told in one line, with all that is there", () => {
    const says = (doc: Doc) => inWords(on(doc), doc);
    expect(says(null)).toEqual({ title: "The score", note: "Cards come by themselves at the right moment" });
    // Not where that is switched off.
    const off = after(null, switchThem(null, false));
    expect(says(off)).toEqual({ title: "The score", note: "Nothing else comes by itself" });
    expect(says({ ...off, auto: { ...off.auto, sting_six: { on: true, seconds: 5 } } }).note).toBe("Some graphics come by themselves");
    const card = after(null, { type: "SHOW_CARD", card: "toss" });
    expect(says(card)).toEqual({ title: "Toss", note: "Stays until you take it off" });
    expect(says(after(after(card, line("bowler")), { type: "SET_HOLD", hold: "card" }))).toEqual({ title: "The stream holds the score", note: 'It says "Score being updated". Also: Toss, Bowler' });
  });

  it("is not even the score where that is hidden, and still what somebody shows", () => {
    const hidden = after(null, { type: "TOGGLE_BUG", visible: false });
    expect(on(hidden)).toMatchObject([{ title: "The score is hidden", off: "Show the score" }]);
    expect(titles(after(hidden, on(hidden)[0]!.command))).toEqual([]);
    expect(titles(after(hidden, { type: "SET_BROADCAST_VIEW", broadcastView: "22" }))).toEqual(["Worm", "The score is hidden"]);
  });

  it("is not forgotten after the match while something was left there", () => {
    expect(leftOn(tap("scorecard"))).toBe(false);
    expect(leftOn(hold("scorecard"))).toBe(true);
    expect(leftOn(hold("bowler"))).toBe(true);
    expect(leftOn(after(hold("scorecard"), { type: "HIDE_CARD" }))).toBe(false);
  });
});

describe("the keys", () => {
  const start = { ...DEMO_PRE_STATE, toss_winner_team_id: null };

  it("are all there from the start, grey, and say why", () => {
    const grey = keys(null, null).filter((k) => k.look === "off");
    expect(grey.every((k) => k.note)).toBe(true);
    expect(key("batsman", null, start)).toMatchObject({ look: "off", note: "Nobody is on strike", hold: null });
    expect(key("scorecard", null, start)).toMatchObject({ look: "off", note: "The match has not started" });
    expect(key("toss", null, start)).toMatchObject({ look: "off", note: "No toss yet" });
    expect(key("scorecard", null, null)).toMatchObject({ look: "off", note: "The match has not started" });
  });

  it("come with what they show, and say whom it is about", () => {
    expect(key("batsman", null)).toMatchObject({ look: "go", kind: "line", note: live.striker_name });
    // How large it is a drawing says: no line of its own for that.
    expect(key("scorecard", null)).toMatchObject({ look: "go", kind: "full", note: null });
    expect(key("target", null)).toMatchObject({ look: "go", kind: "line", note: null });
    expect(key("six", null)).toMatchObject({ look: "go", kind: "moment", note: null, hold: null });
    expect(Object.values(others(at(null))).map((k) => k.kind)).toEqual([null, null, null]);
    expect(key("scorecard", null, DEMO_BREAK_STATE).look).toBe("go");
    expect(key("batsman", null, DEMO_BREAK_STATE).look).toBe("off");
    expect(key("result", null, DEMO_RESULT_STATE).look).toBe("go");
  });

  it("show it and take it off again", () => {
    for (const { id, look, name } of keys(null)) {
      if (look === "off" || ["four", "six", "wicket", "milestone", "free_hit"].includes(id)) continue;
      const doc = tap(id);
      expect(titles(doc), id).toEqual([name]);
      expect(key(id, doc), id).toMatchObject({ look: "on", note: "Tap to take it off" });
      // Also with the switch on: that is for what goes up.
      for (const stay of [false, true]) expect(titles(tap(id, doc, stay)), id).toEqual([]);
    }
  });

  it("leave it there where the switch is on, or a finger stayed on the key", () => {
    const later = AT + 3_600_000;
    expect([titles(tap("scorecard"), later), titles(tap("bowler"), later)]).toEqual([[], []]);
    for (const doc of [tap("scorecard", null, true), hold("scorecard")]) expect(titles(doc, later)).toEqual(["Scorecard"]);
    for (const doc of [tap("bowler", null, true), hold("bowler")]) expect(titles(doc, later)).toEqual(["Bowler"]);
    // One that was about to go: it stays after all.
    expect(titles(hold("scorecard", tap("scorecard")), later)).toEqual(["Scorecard"]);
    expect(key("drinks", null).hold).toBeNull();
  });

  it("are free again as soon as it is gone", () => {
    const doc = tap("last_wicket");
    expect(key("last_wicket", doc, live, AT + 7_999).look).toBe("on");
    expect(key("last_wicket", doc, live, AT + 8_000).look).toBe("go");
  });

  it("stay in their places, whatever happens", () => {
    const places = (doc: Doc, state: LiveMatchState | null) => groupsOf(at(doc, AT, state)).map((g) => [g.title, g.note, ...g.parts.flatMap((p) => [p.title, ...p.keys.map((k) => k.id)])]);
    const all = places(null, null);
    expect(places(after(null, { type: "SET_HOLD", hold: "card" }), live)).toEqual(all);
    expect(places(null, DEMO_RESULT_STATE)).toEqual(all);
  });
});

describe("the groups", () => {
  it("say what is in them, and that something of theirs is on the picture", () => {
    const groups = groupsOf(at(tap("career_bowler")));
    // Those used most first.
    expect(groups.map((g) => g.title)).toEqual(["Players", "Scorecards", "The match", "Charts", "Tournament", "Breaks", "Big moments", "Sponsors"]);
    expect(groups.filter((g) => !g.note)).toEqual([]);
    expect(groups.filter((g) => g.on).map((g) => g.id)).toEqual(["players"]);
  });

  it("say what becomes of a tap", () => {
    const says = (stay: boolean) => Object.fromEntries(groupsOf(at(null), stay).map((g) => [g.id, g.says]));
    expect(says(false)).toMatchObject({ players: "Each goes by itself. Hold a key to leave it there", breaks: "A break stays until you take it off", moments: "Each plays once, over anything else" });
    expect(says(true)).toMatchObject({ players: "Each stays until you take it off", breaks: "A break stays until you take it off" });
  });

  it("have a handful in front of them, the same ones always", () => {
    const labels = (doc: Doc, state: LiveMatchState | null) => handful(groupsOf(at(doc, AT, state))).map((k) => k.label);
    expect(labels(null, live)).toEqual(["Batter on strike", "Bowler", "Scorecard", "Runs needed", "Drinks break", "Our sponsors"]);
    expect(labels(tap("bowler"), null)).toEqual(labels(null, live));
  });

  it("call a break what the scorer's page calls it", () => {
    const names = DESK.find((g) => g.id === "breaks")!.parts[0]!.entries;
    expect(AT_THE_GROUND.map(({ type, label }) => [type, label])).toEqual(names.slice(0, 2).map((e) => [e.id, e.label]));
  });
});

describe("what is no graphic", () => {
  const of = (which: "next" | "hold" | "clear", doc: Doc): RemoteKey => others(at(doc))[which];
  const send = (which: "next" | "hold" | "clear", doc: Doc) => after(doc, of(which, doc).command(false));

  it("clears all of it, a held score too, and both say so", () => {
    const held = send("hold", after(null, { type: "SHOW_CARD", card: "toss" }));
    expect(of("hold", held)).toMatchObject({ look: "on", note: "Tap to let it go on" });
    const clear = send("clear", held);
    expect(titles(clear)).toEqual([]);
    expect(of("hold", clear)).toMatchObject({ look: "go", note: "While a mistake is put right" });
    // Or by its own key, and the rest stays.
    expect(titles(send("hold", held))).toEqual(["Toss"]);
  });

  it("goes through the logos, where there is more than one", () => {
    const logos = (n: number) => after(null, { type: "SET_SPONSORS", sponsors: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Shop ${i}` })) });
    expect(of("next", null)).toMatchObject({ look: "off", note: "No logos on the stream" });
    expect(of("next", logos(1))).toMatchObject({ look: "off", note: "There is only one" });
    const two = logos(2);
    expect(of("next", two)).toMatchObject({ look: "go", note: "In the corner" });
    expect(send("next", two).scene.sponsorIndex).toBe(1);
  });
});

/** One line at 320 px in the app's largest letters, or the keys below it would move. */
it("says nothing that is longer than a key", () => {
  const states = [null, start(), DEMO_BREAK_STATE, live, DEMO_RESULT_STATE];
  const said = states.flatMap((state) => [...keys(null, state), ...Object.values(others(at(null, AT, state)))]).filter((k) => k.note !== live.striker_name);
  expect([...new Set(said.filter((k) => k.label.length > 21 || (k.note?.length ?? 0) > 31).map((k) => `${k.label}: ${k.note}`))]).toEqual([]);
});
function start(): LiveMatchState { return { ...DEMO_PRE_STATE, toss_winner_team_id: null }; }
