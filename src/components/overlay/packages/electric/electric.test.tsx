import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { OwnColours } from "../../overlay-themes";
import { galleryMatch } from "../gallery-data";
import { contrast } from "../shared/colour";
import { electricVars } from "./colour";
import { Figures } from "./letters";
import { Hero } from "./parts/hero";

describe("its letters can be read", () => {
  const SIDES = ["#1d4ed8", "#ffffff", "#000000", "#f7c600", "#16206b", "#1b2a80", "#ffb6d5", "#5b21b6", "#7f7f7f"];
  const OWN: (OwnColours | null)[] = [null, { primary: "#ffffff", accent: "#d4142a" }, { primary: "#101010", accent: "#19e0b4" }, { primary: "#f7c600", accent: "#111111" }];
  const { state } = galleryMatch("live", "normal");

  it.each(OWN)("on every side's enamel, on the night glass and on the lit tile, in %o", (colours) => {
    for (const primary of SIDES) {
      const pair = { primary, secondary: "#ffffff" };
      const vars = electricVars({ state: { ...state, team_colors: { team1: pair, team2: { primary: "#0a7a3d", secondary: "#f5b82e" } } }, colours });
      const grounds: Array<[letters: string, ...on: string[]]> = [
        ["--e1-on", "--e1-main", "--e1-top", "--e1-foot"],
        ["--el-ink", "--el-g0", "--el-g1", "--el-g2"],
        ["--el-soft", "--el-g1", "--el-g2"],
        ["--el-tile-ink", "--el-tile-a", "--el-tile-b"],
      ];
      for (const [letters, ...on] of grounds) for (const ground of on) expect(contrast(vars[letters]!, vars[ground]!), `${letters} on ${ground}, ${primary}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

it("figures are read as a whole and keep their spaces", () => {
  const { container } = render(<Figures>104 & 56*</Figures>);
  expect(container.firstChild).toHaveTextContent("104 & 56*");
  expect(container.lastChild!.textContent).toBe("104\u00a0&\u00a056*");
});

it("a player of the match who made no runs and took no wickets stands there with their side, and without an empty figure", () => {
  const team = { no: 1 as const, name: "Riverside Rangers", code: "RIV", logo: null };
  const { container } = render(<Hero label="Player of the match" person={{ name: "Dev Nair", photo: null, side: 1 }} side={1} crest={team} title="Dev Nair" sub="Player of the match" facts={[]} />);
  expect(container).toHaveTextContent(/Player of the match.*Dev Nair.*Riverside Rangers/);
  expect(container.querySelector("b")).toBeNull();
});
