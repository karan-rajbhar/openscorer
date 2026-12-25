import { existsSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { drawElement } from "~/test/draw-element";
import type { LayoutMode, LiveMatchState } from "../../types";
import { OverlayElement } from "../element";
import { galleryElementProps } from "../gallery";
import { GALLERY_DATA, GALLERY_STATES, galleryMatch } from "../gallery-data";
import { OverlayPackageScope } from "../registry";
import { contrast } from "../shared";
import type { StingKind } from "../types";
import { goldVars } from "./colours";

const LOOK = "franchise-night";
const LAYOUTS: LayoutMode[] = ["bottom", "top", "compact"];
const KINDS: StingKind[] = ["four", "six", "wicket", "fifty", "hundred", "three_for", "five_for", "hat_trick", "free_hit", "milestone"];
const live = galleryMatch("live", "normal").state;

describe.each(GALLERY_DATA)("with %s data", (data) => {
  const isWhole = ({ words, html }: ReturnType<typeof drawElement>) => {
    expect(html).not.toMatch(/undefined|NaN|\bnull\b/);
    expect(words).toMatch(/\w/);
  };

  it("the bar is whole in every phase and place", () => {
    for (const state of GALLERY_STATES) for (const layout of LAYOUTS) isWhole(drawElement(LOOK, "scoreBug", { data, state, layout }));
  });

  it("every event card is whole, and its pictures are there", () => {
    for (const kind of KINDS) {
      const card = drawElement(LOOK, "sting", { data, kind });
      isWhole(card);
      for (const [file] of card.html.matchAll(/\/overlay\/gold\/[\w-]+\.webp/g)) expect(existsSync(`public${file}`), file).toBe(true);
    }
  });

  it("the opener is whole", () => isWhole(drawElement(LOOK, "matchIntro", { data })));
});

const bar = (state: LiveMatchState) => (
  <OverlayPackageScope theme={LOOK} state={state}>
    <OverlayElement id="scoreBug" present props={{ ...galleryElementProps("scoreBug", { state: "live" }), state }} />
  </OverlayPackageScope>
);

it("the batters keep their rows when they cross, only the mark of the strike moves", () => {
  const { container, rerender } = render(bar(live));
  const look = () => ({
    names: container.textContent!.match(/Iyer|Carter/gi),
    mark: container.querySelector<HTMLElement>("[style*='translateY']")!.style.transform,
  });
  const before = look();
  rerender(bar({ ...live, striker_id: live.non_striker_id, striker_name: live.non_striker_name, striker_runs: live.non_striker_runs, striker_balls: live.non_striker_balls, non_striker_id: live.striker_id, non_striker_name: live.striker_name, non_striker_runs: live.striker_runs, non_striker_balls: live.striker_balls }));
  expect(look().names).toEqual(before.names);
  expect(look().mark).not.toBe(before.mark);
});

it("the opener has faces only where both sides have one", () => {
  const { state, match } = galleryMatch("pre", "photos");
  const faces = (given: typeof match) => drawElement(LOOK, "matchIntro", { data: "photos" }, { state, match: given }).html.match(/<image /g)?.length ?? 0;
  expect(faces(match)).toBe(2);
  const nobody = match.team2!.team_players!.map((p) => ({ ...p, user: { ...p.user!, avatar_url: null } }));
  expect(faces({ ...match, team2: { ...match.team2!, team_players: nobody } })).toBe(0);
});

it("a sponsor whose logo does not load is named", () => {
  const props = { ...galleryElementProps("sponsors", { state: "live" }), sponsor: { id: "s", name: "Northfield Builders", logoUrl: "https://example.com/gone.png" } };
  render(
    <OverlayPackageScope theme={LOOK} state={live}>
      <OverlayElement id="sponsors" present props={props} />
    </OverlayPackageScope>,
  );
  fireEvent.error(screen.getByAltText("Northfield Builders"));
  expect(screen.getByText("Northfield Builders")).toBeInTheDocument();
});

describe("colours", () => {
  it.each([null, ["#ffffff", "#d4142a"], ["#101010", "#19e0b4"], ["#ffd400", "#0a2a6b"], ["#7f7f7f", "#7f7f7f"]])("%s as the producer's own: what is written can be read", (own) => {
    const vars = goldVars({ state: live, colours: own && { primary: own[0]!, accent: own[1]! } });
    for (const letters of ["text", "soft", "mist", "gold"]) expect(contrast(vars[`--g-${letters}`]!, vars["--g-night"]!)).toBeGreaterThan(4.5);
    expect(contrast(vars["--g-on-gold"]!, vars["--g-metal-4"]!)).toBeGreaterThan(4.5);
  });

  it.each(["#ffffff", "#000000", "#ffd400", "#0b1a4a", "#c8102e", "#8fd3ff", "#7f7f7f"])("a side in %s: its letters can be read on its enamel, from top to foot", (primary) => {
    const vars = goldVars({ state: { ...live, team_colors: { team1: { primary, secondary: "#ffffff" }, team2: null } }, colours: null });
    for (const at of [0, 1, 2]) expect(contrast(vars["--s1-ink"]!, vars[`--s1-enamel-${at}`]!)).toBeGreaterThan(4.5);
  });
});
