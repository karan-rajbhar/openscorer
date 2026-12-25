import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { drawElement } from "~/test/draw-element";
import type { LiveMatchState } from "../../types";
import { OverlayElement } from "../element";
import { GALLERY_LAYOUTS, galleryElementProps } from "../gallery";
import { GALLERY_DATA, GALLERY_STATES, galleryMatch } from "../gallery-data";
import type { PersonMark, TeamMark } from "../parts";
import { OverlayPackageScope } from "../registry";
import { contrast } from "../shared";
import { OVERLAY_ELEMENTS, type StingKind } from "../types";
import { vars } from "./colours";
import { PARTS } from "./parts";

const LOOK = "clean-air";
const { Banner, Hero, People, Versus } = PARTS;
const KINDS: StingKind[] = ["four", "six", "wicket", "fifty", "hundred", "three_for", "five_for", "hat_trick", "free_hit", "milestone"];
const live = galleryMatch("live", "normal").state;

describe.each(GALLERY_DATA)("with %s data", (data) => {
  const faultless = ({ html }: ReturnType<typeof drawElement>, what: string) => expect(html, what).not.toMatch(/undefined|NaN|\bnull\b/);

  it("every graphic is whole", () => {
    for (const id of OVERLAY_ELEMENTS) faultless(drawElement(LOOK, id, { data }), id);
    for (const kind of KINDS) faultless(drawElement(LOOK, "sting", { data, kind }), kind);
  });

  it("so is the bar in every phase and place", () => {
    for (const state of GALLERY_STATES) for (const layout of GALLERY_LAYOUTS) faultless(drawElement(LOOK, "scoreBug", { data, state, layout }), `${state} ${layout}`);
  });
});

it("the batters keep their rows when they cross, only the strip under them moves", () => {
  const bar = (state: LiveMatchState) => (
    <OverlayPackageScope theme={LOOK} state={state}>
      <OverlayElement id="scoreBug" present props={{ ...galleryElementProps("scoreBug", { state: "live" }), state }} />
    </OverlayPackageScope>
  );
  const { container, rerender } = render(bar(live));
  const now = () => ({ names: container.textContent!.match(/Iyer|Carter/gi), strip: container.querySelector("[data-row] > canvas")!.parentElement!.dataset.row });
  const before = now();
  rerender(bar({ ...live, striker_id: live.non_striker_id, striker_name: live.non_striker_name, striker_runs: live.non_striker_runs, striker_balls: live.non_striker_balls, non_striker_id: live.striker_id, non_striker_name: live.striker_name, non_striker_runs: live.striker_runs, non_striker_balls: live.striker_balls }));
  expect(now().names).toEqual(before.names);
  expect(now().strip).not.toBe(before.strip);
});

describe("in a card", () => {
  const show = (part: ReactNode) => render(<OverlayPackageScope theme={LOOK} state={live}>{part}</OverlayPackageScope>).container;
  const one: TeamMark = { no: 1, name: "Riverside Rangers", code: "RIV", logo: null };
  const two: TeamMark = { no: 2, name: "Harbour Hawks", code: "HAW", logo: null };
  const photo = "https://example.com/face.jpg";
  const person: PersonMark = { name: "Ravi Iyer", photo: null, side: 1 };

  it("a person is as strong without a photo: their side's crest takes its place", () => {
    const hero = (face: string | null) => show(<Hero label="Career" person={{ ...person, photo: face }} side={1} crest={one} title="Ravi Iyer" figure={{ value: "1,184", note: "runs" }} facts={[{ label: "Best", value: 88 }]} />);
    const bare = hero(null);
    expect(bare.querySelector("img")).toBeNull();
    expect(bare).toHaveTextContent(/RIV.*Ravi Iyer.*1,184.*runs.*88.*Best/i);
    expect(hero(photo).innerHTML).toContain(photo);
  });

  it("two sides have a foot only where there is something to say of one of them", () => {
    expect(show(<Versus left={{ team: one, value: "138-5" }} right={{ team: two }} />)).toHaveTextContent(/138-5/);
    expect(show(<Versus left={{ team: one }} right={{ team: two }} />).textContent).not.toMatch(/\d/);
  });

  it("people have faces only where one of them has a photo", () => {
    const faces = (first: string | null) => {
      const people = [{ id: "a", name: "Ravi Iyer", photo: first }, { id: "b", name: "Ben Carter", mark: "wk" }];
      return show(<People label="Playing XI" side={1} people={people} photos />).querySelectorAll("[data-avatar]").length;
    };
    expect(faces(null)).toBe(0);
    expect(faces(photo)).toBe(2);
  });

  it("a strong line ends with its figure", () => {
    expect(show(<Banner side={1} text="Riverside Rangers" figure={{ value: "138-5", note: "20 overs" }} />)).toHaveTextContent(/Rangers.*138-5.*20 overs$/);
  });
});

describe("letters can be read", () => {
  const held = (v: Record<string, string>, letters: string, grounds: string[]) => {
    for (const ground of grounds) expect(contrast(v[letters]!, v[ground]!), `${letters} on ${ground}`).toBeGreaterThanOrEqual(4.5);
  };

  it.each([null, ["#ffffff", "#d4142a"], ["#101010", "#19e0b4"], ["#ffd400", "#0a2a6b"], ["#7f7f7f", "#7f7f7f"]])("in the producer's colours %s", (own) => {
    const v = vars({ state: live, colours: own && { primary: own[0]!, accent: own[1]! } });
    for (const name of ["ink", "gold", "call", "four", "six", "wicket"]) {
      held(v, `--air-${name}-on`, [1, 2, 3].map((i) => `--air-${name}-${i}`));
      // Quiet letters stand in the middle and below, not where the light falls.
      held(v, `--air-${name}-soft`, [2, 3].map((i) => `--air-${name}-${i}`));
    }
  });

  it.each(["#ffffff", "#000000", "#ffd400", "#0b1a4a", "#c8102e", "#8fd3ff", "#7f7f7f"])("on the silk of a side in %s", (primary) => {
    const v = vars({ state: { ...live, team_colors: { team1: { primary, secondary: "#ffffff" }, team2: null } }, colours: null });
    held(v, "--air-side1-on", ["--air-side1-silk"]);
    held(v, "--air-side1-strip-on", ["--air-side1-strip"]);
  });
});
