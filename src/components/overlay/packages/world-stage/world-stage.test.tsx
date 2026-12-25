// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawElement } from "~/test/draw-element";
import type { LiveMatchState } from "../../types";
import { OverlayElement } from "../element";
import { GALLERY_LAYOUTS, galleryElementProps, type GalleryOptions } from "../gallery";
import { GALLERY_DATA, GALLERY_STATES, galleryMatch } from "../gallery-data";
import { OverlayPackageScope } from "../registry";
import { contrast } from "../shared";
import type { OverlayElementId } from "../types";
import s from "./stage.module.css";
import { vars } from "./theme";

const LOOK = "world-event";
const KINDS = ["six", "four", "wicket", "fifty", "hundred", "three_for", "five_for", "hat_trick", "free_hit", "milestone"];

afterEach(() => vi.useRealTimers());

/** The bar at the end of a chase, and what it is after the next ball. */
function bar() {
  const props = galleryElementProps("scoreBug", { state: "live" });
  const page = (change: Partial<LiveMatchState> = {}) => {
    const state = { ...props.state, ...change };
    return (
      <OverlayPackageScope theme={LOOK} state={state}>
        <OverlayElement id="scoreBug" present props={{ ...props, state }} />
      </OverlayPackageScope>
    );
  };
  const { container, rerender } = render(page());
  const faces = () => [...container.querySelectorAll(`.${s.pair} .${s.who}`)].map((row) => `${row.textContent}${row.classList.contains(s.on!) ? "*" : ""}`);
  return { state: props.state, container, faces, then: (change: Partial<LiveMatchState>) => rerender(page(change)) };
}

describe.each(GALLERY_DATA)("with the %s match", (data) => {
  it("everything this look draws itself has only words that are known", () => {
    const wrong = vi.spyOn(console, "error");
    const asked: Array<[OverlayElementId, Partial<GalleryOptions>]> = [
      ...GALLERY_STATES.flatMap((state) => GALLERY_LAYOUTS.map((layout) => ["scoreBug", { state, layout }] as [OverlayElementId, Partial<GalleryOptions>])),
      ...KINDS.map((kind) => ["sting", { kind }] as [OverlayElementId, Partial<GalleryOptions>]),
      ["matchIntro", {}],
      ["sponsors", {}],
      ["ticker", {}],
    ];
    for (const [id, options] of asked) {
      const { words, html } = drawElement(LOOK, id, { ...options, data });
      expect(words || html, `${id} ${JSON.stringify(options)}`).toMatch(/\w/);
      expect(words, `${id} ${JSON.stringify(options)}`).not.toMatch(/null|undefined|NaN/);
    }
    expect(wrong).not.toHaveBeenCalled();
  });
});

describe("the bar", () => {
  it("moves the bat to who faces, and leaves the batters where they stand", () => {
    const { state, faces, then } = bar();
    const [facing, other] = faces().map((name) => name.replace("*", ""));
    expect(faces()).toEqual([`${facing}*`, other]);
    then({ striker_id: state.non_striker_id, striker_name: state.non_striker_name, non_striker_id: state.striker_id, non_striker_name: state.striker_name });
    expect(faces()).toEqual([facing, `${other}*`]);
  });

  it("says for a moment who is out, then the line goes on", () => {
    vi.useFakeTimers();
    const { state, container, then } = bar();
    const line = () => container.querySelector(`.${s.strip} > :not([aria-hidden])`)!.textContent;
    const { name, runs, balls } = state.last_wicket!;
    expect(line()).toMatch(/need 19/i);
    then({ total_wickets: state.total_wickets! + 1 });
    expect(line()).toContain(`Out ${name} ${runs} (${balls})`);
    act(() => vi.advanceTimersByTime(8_000));
    expect(line()).not.toContain(name);
  });
});

it("before the match a player of each side is shown, or none of either", () => {
  const { match } = galleryMatch("pre", "photos");
  const faces = (team2 = match.team2) => drawElement(LOOK, "matchIntro", { data: "photos" }, { match: { ...match, team2 } }).html.match(/data:image|<img[^>]*avatar/g)?.length ?? 0;
  const bare = { ...match.team2!, team_players: match.team2!.team_players!.map((p) => ({ ...p, user: { ...p.user!, avatar_url: null } })) };
  expect(faces() - faces(bare)).toBe(2);
});

it.each(["ffffff-d4142a", "101010-19e0b4", "ffd500-0a7d33", "0f4c81-ffb020", "777777-888888", "ff00ff-00ffff"])("in the producer's colours %s every letter can be read", (two) => {
  const [primary, accent] = two.split("-").map((hex) => `#${hex}`) as [string, string];
  const c = vars({ state: galleryMatch("live", "normal").state, colours: { primary, accent } });
  expect([c["--ws-lacquer2"], c["--ws-vivid2"]]).toEqual([primary, accent]);
  for (const [letters, grounds] of Object.entries({ onLacquer: ["lacquer1", "lacquer2", "lacquer3"], onLacquer2: ["lacquer1", "lacquer2", "lacquer3"], onVivid: ["vivid1", "vivid2"] })) {
    for (const ground of grounds) expect(contrast(c[`--ws-${letters}`]!, c[`--ws-${ground}`]!), `${letters} on ${ground}`).toBeGreaterThanOrEqual(4.5);
  }
  for (const ink of ["ink", "ink2", "ink3"]) expect(contrast(c[`--ws-${ink}`]!, "#ffffff"), ink).toBeGreaterThanOrEqual(4.5);
});
