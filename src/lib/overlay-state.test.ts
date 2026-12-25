import { describe, expect, it } from "vitest";
import {
  applyOverlayPatch,
  automaticRules,
  autoRulesIn,
  DEFAULT_AUTO_RULES,
  isAutomatic,
  manualAutoRules,
  overlayPatchOf,
  parseOverlayState,
  sponsorsFromLines,
  sceneOf,
  snapshotsOf,
  strapEndsAt,
  strapOnAir,
  type OverlayCommandInput,
  type OverlayStateDoc,
} from "./overlay-state";

const NOW = 1_700_000_000_000;

describe("overlayPatchOf", () => {
  it("keeps what stays on air in the scene, field by field", () => {
    expect(
      overlayPatchOf({ type: "SET_THEME", theme: "summer-bash" }, NOW),
    ).toEqual({ scene: { theme: "summer-bash" } });
    expect(
      overlayPatchOf({ type: "SET_BROADCAST_VIEW", broadcastView: null }, NOW),
    ).toEqual({ scene: { view: null }, cleared: { view: NOW } });
    expect(
      overlayPatchOf({ type: "SHOW_CARD", card: "scorecard" }, NOW),
    ).toMatchObject({ scene: { card: "scorecard" } });
    expect(
      overlayPatchOf(
        { type: "TOGGLE_TICKER", visible: true, tickerText: " Next: Sat " },
        NOW,
      ),
    ).toEqual({ scene: { tickerVisible: true, tickerText: "Next: Sat" } });
  });

  it("maps old theme ids to the current themes", () => {
    for (const [old, now] of [
      ["starsports", "franchise-night"],
      ["light", "world-event"],
      ["volt", "summer-bash"],
    ]) {
      expect(overlayPatchOf({ type: "SET_THEME", theme: old }, NOW)).toEqual({
        scene: { theme: now },
      });
    }
  });

  it("turns an event card into a cue stamped with the server's time", () => {
    expect(
      overlayPatchOf(
        { type: "TRIGGER_STING", stingType: "six", id: "c1" },
        NOW,
      ),
    ).toEqual({ cue: { id: "c1", kind: "six", at: NOW } });
  });

  it("stores a lower third with when it went up, and only known fields", () => {
    const patch = overlayPatchOf(
      {
        type: "SHOW_STRAP",
        strap: {
          id: "s1",
          type: "custom",
          title: "Play resumes at 3:30",
          durationMs: 8000,
          // @ts-expect-error not a strap field
          onclick: "alert(1)",
        },
      },
      NOW,
    );
    expect(patch).toEqual({
      strap: {
        id: "s1",
        type: "custom",
        title: "Play resumes at 3:30",
        durationMs: 8000,
        at: NOW,
      },
    });
  });

  it("clears every one-off graphic", () => {
    expect(overlayPatchOf({ type: "PANIC_CLEAR" }, NOW)).toEqual({
      scene: { view: null, card: "none", hold: null },
      strap: null,
      cue: null,
      // The automatic ones go too.
      cleared: { view: NOW, card: NOW, strap: NOW, sting: NOW },
    });
  });

  it("stamps the layer a Take off clears, so automatic graphics go too", () => {
    expect(overlayPatchOf({ type: "HIDE_CARD" }, NOW)).toEqual({
      scene: { card: "none" },
      cleared: { card: NOW },
    });
    expect(overlayPatchOf({ type: "HIDE_STRAP" }, NOW)).toEqual({
      strap: null,
      cleared: { strap: NOW },
    });
    // Another view on air is not a take off.
    const next = overlayPatchOf(
      { type: "SET_BROADCAST_VIEW", broadcastView: "14" },
      NOW,
    );
    expect(next).toMatchObject({ scene: { view: "14", card: "none" } });
    expect(next).not.toHaveProperty("cleared");
    let doc = applyOverlayPatch(
      null,
      overlayPatchOf({ type: "HIDE_CARD" }, NOW)!,
      null,
      NOW,
    );
    doc = applyOverlayPatch(
      doc,
      overlayPatchOf({ type: "HIDE_STRAP" }, NOW + 1)!,
      null,
      NOW + 1,
    );
    expect(doc.cleared).toEqual({ card: NOW, strap: NOW + 1 });
    expect(parseOverlayState(JSON.parse(JSON.stringify(doc)))?.cleared).toEqual(
      doc.cleared,
    );
  });

  it("rests what comes by itself after a second take-off in a row", () => {
    const S = 1000;
    const after = (...sent: Array<[at: number, cmd: OverlayCommandInput]>) =>
      sent.reduce<OverlayStateDoc | null>(
        (doc, [at, cmd]) =>
          applyOverlayPatch(
            doc,
            overlayPatchOf(cmd, NOW + at * S)!,
            null,
            NOW + at * S,
          ),
        null,
      )!.cleared?.rest;
    const clear: OverlayCommandInput = { type: "PANIC_CLEAR" };
    const cardOff: OverlayCommandInput = { type: "HIDE_CARD" };
    const viewOff: OverlayCommandInput = {
      type: "SET_BROADCAST_VIEW",
      broadcastView: null,
    };
    expect(after([0, clear])).toBeUndefined();
    expect(after([0, clear], [59, clear])).toBe(NOW + 59 * S);
    expect(after([0, clear], [60, clear])).toBeUndefined();
    // A card and a view are the same place.
    expect(after([0, cardOff], [20, viewOff])).toBe(NOW + 20 * S);
    expect(after([0, cardOff], [1, { type: "HIDE_STRAP" }])).toBeUndefined();

    // Taking off one's own graphics says nothing about the others.
    const own: OverlayCommandInput = { type: "SHOW_CARD", card: "scorecard" };
    expect(after([0, own], [5, cardOff], [9, own], [15, cardOff])).toBeUndefined();
    expect(after([0, own], [5, clear], [9, own], [15, clear])).toBeUndefined();
    expect(after([0, own], [5, clear], [15, clear])).toBe(NOW + 15 * S);

    // Pressed twice, or by two people at once, it is one take-off.
    expect(after([0, own], [5, cardOff], [6, cardOff])).toBeUndefined();
    expect(after([0, clear], [2, clear])).toBeUndefined();
    expect(after([0, clear], [2, clear], [20, clear])).toBe(NOW + 20 * S);

    const doc = applyOverlayPatch(null, { cleared: { rest: NOW } }, null, NOW);
    expect(parseOverlayState(JSON.parse(JSON.stringify(doc)))?.cleared).toEqual(
      { rest: NOW },
    );
  });

  it("refuses what the overlay would not know", () => {
    expect(
      overlayPatchOf(
        { type: "TRIGGER_STING", stingType: "nope" as never },
        NOW,
      ),
    ).toBeNull();
    expect(
      overlayPatchOf({ type: "SET_LAYOUT", layout: "sideways" as never }, NOW),
    ).toBeNull();
    expect(
      overlayPatchOf(
        {
          type: "SET_CUSTOM_COLORS",
          customColors: { primary: "red", accent: "#fff" },
        },
        NOW,
      ),
    ).toBeNull();
    expect(overlayPatchOf({ type: "MADE_UP" }, NOW)).toBeNull();
    // A toggle without a value says nothing the server can store.
    expect(overlayPatchOf({ type: "TOGGLE_BUG" }, NOW)).toBeNull();
  });

  it("validates automatic rules", () => {
    expect(
      overlayPatchOf(
        {
          type: "SET_AUTO",
          auto: {
            wicket: { on: false, seconds: 999 },
            "Bad Id": { on: true, seconds: 4 },
          },
        },
        NOW,
      ),
    ).toEqual({ auto: { wicket: { on: false, seconds: 120 } } });
  });
});

describe("the stored state", () => {
  it("is what applying each command gives, and survives a read back", () => {
    let doc: OverlayStateDoc | null = null;
    const commands = [
      { type: "SET_THEME", theme: "world-event", id: "a" },
      { type: "SET_LAYOUT", layout: "top", id: "b" },
      { type: "SHOW_CARD", card: "toss", id: "c" },
      { type: "TRIGGER_STING", stingType: "wicket", id: "d" },
    ] as const;
    for (const cmd of commands) {
      doc = applyOverlayPatch(doc, overlayPatchOf(cmd, NOW)!, cmd.id, NOW);
    }
    expect(doc).toMatchObject({
      version: 4,
      last_command_id: "d",
      scene: { theme: "world-event", layout: "top", card: "toss" },
      cue: { id: "d", kind: "wicket", at: NOW },
    });
    const back = parseOverlayState(JSON.parse(JSON.stringify(doc)))!;
    expect({ ...back, scene: sceneOf({}, back.scene) }).toEqual({
      ...doc,
      scene: sceneOf({}, doc!.scene),
    });
  });

  it("drops what is not valid when read", () => {
    const parsed = parseOverlayState({
      version: 2,
      scene: { theme: "volt", layout: "diagonal", card: "toss", sponsors: "x" },
      cue: { id: "x", kind: "dance", at: 1 },
    });
    expect(parsed?.scene).toEqual({
      theme: "summer-bash",
      card: "toss",
      view: null,
    });
    expect(parsed?.cue).toBeNull();
    expect(parseOverlayState(null)).toBeNull();
  });
});

describe("sponsorsFromLines", () => {
  it("keeps each named sponsor whole and gives new lines unused ids", () => {
    const onAir = [
      { id: "s1", name: "Smith Builders", logoUrl: "https://cdn.example.com/a.png" },
      { id: "s2", name: "Riverside Dairy", tagline: "Fresh daily" },
    ];
    expect(
      sponsorsFromLines(" riverside dairy \n\nNew One\nSmith Builders\n", onAir),
    ).toEqual([
      { id: "s2", name: "Riverside Dairy", tagline: "Fresh daily" },
      { id: "s3", name: "New One" },
      { id: "s1", name: "Smith Builders", logoUrl: "https://cdn.example.com/a.png" },
    ]);
    // A name twice: the second line is a sponsor of its own.
    expect(
      sponsorsFromLines("Smith Builders\nSmith Builders", onAir).map((s) => s.id),
    ).toEqual(["s1", "s2"]);
    expect(sponsorsFromLines("", onAir)).toEqual([]);
  });
});

describe("sceneOf", () => {
  it("starts from the defaults and the link, and the control room wins", () => {
    expect(sceneOf({}, null)).toMatchObject({
      theme: "franchise-night",
      colours: null,
      layout: "bottom",
      view: null,
      showBug: true,
      sound: false,
    });
    // An old link names a look that is gone: the one nearest to it.
    expect(
      sceneOf({ layout: "compact", theme: "minimal" }, null),
    ).toMatchObject({
      layout: "compact",
      theme: "world-event",
    });
    // The old graphics-suite link: the score bar, as every link starts.
    expect(sceneOf({ layout: "broadcast" }, null)).toEqual(sceneOf({}, null));
    expect(sceneOf({ layout: "compact" }, { layout: "top" }).layout).toBe(
      "top",
    );
  });
});

describe("one graphic at a time", () => {
  it("takes a view off for a card and a card off for a view", () => {
    let doc: OverlayStateDoc | null = null;
    const put = (cmd: Parameters<typeof overlayPatchOf>[0]) => {
      doc = applyOverlayPatch(doc, overlayPatchOf(cmd, NOW)!, null, NOW);
      return doc.scene;
    };
    expect(
      put({ type: "SET_BROADCAST_VIEW", broadcastView: "22" }),
    ).toMatchObject({ view: "22", card: "none" });
    expect(put({ type: "SHOW_CARD", card: "toss" })).toMatchObject({
      view: null,
      card: "toss",
    });
    expect(
      put({ type: "SET_BROADCAST_VIEW", broadcastView: "46" }),
    ).toMatchObject({ view: "46", card: "none" });
  });

  it("shows the card where both were stored before that was so", () => {
    expect(
      parseOverlayState({ scene: { view: "22", card: "toss" } })?.scene,
    ).toEqual({ view: null, card: "toss" });
    expect(
      parseOverlayState({ scene: { view: "22", card: "none" } })?.scene,
    ).toEqual({ view: "22", card: "none" });
  });
});

describe("the producer's own colours", () => {
  const colours = { primary: "#0f4c81", accent: "#FFB020" };

  it("sets them, and takes them off again", () => {
    expect(overlayPatchOf({ type: "SET_COLOURS", colours }, NOW)).toEqual({
      scene: { colours },
    });
    expect(overlayPatchOf({ type: "SET_COLOURS", colours: null }, NOW)).toEqual(
      { scene: { colours: null } },
    );
  });

  it("takes the command of an app from before the three looks", () => {
    expect(
      overlayPatchOf({ type: "SET_CUSTOM_COLORS", customColors: colours }, NOW),
    ).toEqual({ scene: { colours } });
  });

  it.each([
    ["no colours", undefined],
    ["one colour", { primary: "#0f4c81" }],
    ["a colour's name", { primary: "red", accent: "#ffb020" }],
    ["a short colour", { primary: "#0f4c81", accent: "#fb0" }],
    ["more than a colour", { primary: "#0f4c81;x:url(//a)", accent: "#ffb020" }],
    ["a list", { primary: ["#0f4c81"], accent: ["#ffb020"] }],
  ])("refuses %s", (_what, given) => {
    const sent = given as never;
    expect(
      overlayPatchOf({ type: "SET_COLOURS", colours: sent }, NOW),
    ).toBeNull();
    expect(
      overlayPatchOf({ type: "SET_CUSTOM_COLORS", customColors: sent }, NOW),
    ).toBeNull();
    // Stored all the same, it is as if there were none.
    expect(parseOverlayState({ scene: { colours: sent } })?.scene).toEqual({});
  });

  it("keeps only the two colours, and keeps them when the look changes", () => {
    const patch = overlayPatchOf(
      { type: "SET_COLOURS", colours: { ...colours, more: "x" } as never },
      NOW,
    )!;
    let doc = applyOverlayPatch(null, patch, "c", NOW);
    doc = applyOverlayPatch(
      doc,
      overlayPatchOf({ type: "SET_THEME", theme: "world-event" }, NOW)!,
      "t",
      NOW,
    );
    const read = parseOverlayState(JSON.parse(JSON.stringify(doc)))!;
    expect(read.scene).toEqual({ colours, theme: "world-event" });
    expect(sceneOf({ theme: "summer-bash" }, read.scene)).toMatchObject({
      colours,
      theme: "world-event",
    });
  });

  it("goes on with the two colours of the former look Custom", () => {
    const stored = { theme: "custom", customColors: colours };
    expect(parseOverlayState({ scene: stored })?.scene).toEqual({
      theme: "franchise-night",
      colours,
    });
    // Its colours were kept beside every other look, and not drawn there.
    expect(
      parseOverlayState({ scene: { ...stored, theme: "light" } })?.scene,
    ).toEqual({ theme: "world-event" });
    // Taken off since.
    expect(
      parseOverlayState({ scene: { ...stored, colours: null } })?.scene.colours,
    ).toBeNull();
  });
});

describe("lower thirds and automatic rules", () => {
  const base = applyOverlayPatch(
    null,
    overlayPatchOf(
      {
        type: "SHOW_STRAP",
        strap: { id: "s", type: "batsman", title: "", durationMs: 8000 },
      },
      NOW,
    )!,
    "s",
    NOW,
  );

  it("keeps a lower third on air for its duration only", () => {
    expect(strapOnAir(base, NOW + 7000)?.id).toBe("s");
    expect(strapOnAir(base, NOW + 9000)).toBeNull();
    expect(strapEndsAt(base)).toBe(NOW + 8000);
    const held = { ...base, strap: { ...base.strap!, durationMs: -1 } };
    expect(strapOnAir(held, NOW + 3_600_000)?.id).toBe("s");
    expect(strapEndsAt(held)).toBeNull();
  });

  it("is automatic until the producer takes over", () => {
    expect(isAutomatic(null)).toBe(true);
    expect(isAutomatic({ ...base, auto: manualAutoRules() })).toBe(false);
    expect(isAutomatic({ ...base, auto: DEFAULT_AUTO_RULES })).toBe(true);
    // Replays (off until OBS is set up) do not count.
    expect(
      isAutomatic({ ...base, auto: automaticRules(manualAutoRules()) }),
    ).toBe(true);
    expect(automaticRules(manualAutoRules()).replay_wicket?.on).toBe(false);
  });

  it("reads rules stored under the old ids", () => {
    const rules = autoRulesIn({
      ...base,
      auto: { wicket: { on: false, seconds: 9 }, milestone: { on: false, seconds: 5 } },
    });
    expect(rules.sting_wicket).toEqual({ on: false, seconds: 9 });
    expect(rules.batter_milestone?.on).toBe(false);
    expect(rules.hat_trick?.on).toBe(false);
    expect(rules.sting_six?.on).toBe(true);
  });
});

describe("Stream Deck commands", () => {
  it("are all things the overlay state takes", async () => {
    const { REMOTE_ACTIONS, remoteCommandFor } = await import(
      "~/lib/overlay/remote-actions"
    );
    for (const { id } of REMOTE_ACTIONS) {
      expect(overlayPatchOf(remoteCommandFor(id, NOW), NOW), id).not.toBeNull();
    }
  });

  it("moves the sponsor rotation on", () => {
    const patch = overlayPatchOf({ type: "NEXT_SPONSOR" }, NOW)!;
    expect(patch).toEqual({ nextSponsor: true });
    const once = applyOverlayPatch(null, patch, null, NOW);
    expect(applyOverlayPatch(once, patch, null, NOW).scene.sponsorIndex).toBe(
      2,
    );
  });
});

describe("replays, holds and snapshots", () => {
  it("names the replay scene and holds the overlay", () => {
    expect(
      overlayPatchOf({ type: "SET_REPLAY_SCENE", replayScene: " Replay " }, NOW),
    ).toEqual({ scene: { replayScene: "Replay" } });
    expect(overlayPatchOf({ type: "SET_HOLD", hold: "black" }, NOW)).toEqual({
      scene: { hold: "black" },
    });
    expect(overlayPatchOf({ type: "SET_HOLD", hold: null }, NOW)).toEqual({
      scene: { hold: null },
    });
    expect(
      overlayPatchOf({ type: "SET_HOLD", hold: "grey" as never }, NOW),
    ).toBeNull();
    const doc = applyOverlayPatch(
      null,
      overlayPatchOf({ type: "SET_HOLD", hold: "card" }, NOW)!,
      "h",
      NOW,
    );
    expect(parseOverlayState(JSON.parse(JSON.stringify(doc)))?.scene.hold).toBe(
      "card",
    );
  });

  it("takes the new graphics' views, straps and message forms", () => {
    expect(
      overlayPatchOf({ type: "SET_BROADCAST_VIEW", broadcastView: "42" }, NOW),
    ).toMatchObject({ scene: { view: "42" } });
    const patch = overlayPatchOf(
      {
        type: "SHOW_STRAP",
        strap: { id: "m", type: "message", title: "Lunch", form: "single" },
      },
      NOW,
    );
    expect(patch?.strap).toMatchObject({ type: "message", form: "single" });
  });

  it("validates and caps snapshots, and stores them", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      team: `Team ${i}`,
      played: 5,
      won: 3,
      lost: 2,
      points: 6,
      nrr: 0.25,
    }));
    const snap = snapshotsOf({
      pointsTable: { title: "Group A", rows: [...rows, { team: "" }] },
      leaderboard: {
        title: "Most runs",
        metric: "Runs",
        rows: [{ name: "A", value: 120 }, { name: "", value: 3 }],
      },
      mostWickets: { title: "Most wickets", rows: [{ name: "B", value: 9 }] },
      nextFixture: { team1: "One", team2: "Two", team1Logo: "javascript:x" },
      series: { "p-1": { matches: 4, runs: 80, best: "3-12" }, "bad id!": { matches: 1 } },
    })!;
    expect(snap.pointsTable?.rows).toHaveLength(16);
    expect(snap.leaderboard?.rows).toEqual([
      { name: "A", team: null, value: 120, detail: null, playerId: null },
    ]);
    expect(snap.mostWickets).toMatchObject({ title: "Most wickets", rows: [{ name: "B", value: 9 }] });
    expect(snap.nextFixture?.team1Logo).toBeNull();
    expect(Object.keys(snap.series ?? {})).toEqual(["p-1"]);
    const patch = overlayPatchOf({ type: "SET_SNAPSHOTS", snapshots: snap }, NOW)!;
    const doc = applyOverlayPatch(null, patch, "s", NOW);
    expect(doc.snapshots?.pointsTable?.title).toBe("Group A");
    expect(JSON.stringify(doc.snapshots).length).toBeLessThan(16 * 1024);
    expect(parseOverlayState(JSON.parse(JSON.stringify(doc)))?.snapshots).toEqual(
      doc.snapshots,
    );
    expect(overlayPatchOf({ type: "SET_SNAPSHOTS", snapshots: null }, NOW)).toEqual({
      snapshots: null,
    });
  });
});
