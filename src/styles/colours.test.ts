import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { INK } from "~/lib/pdf/ink";

/** `--name: h s% l%` of a theme, as [h, s, l]. */
type Tokens = Record<string, readonly [number, number, number]>;

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");
const css = read("src/styles/globals.css");
const app = read("mobile/src/ui/theme.ts");

function web(selector: string): Tokens {
  const block = css.split(`\n  ${selector} {\n`).find((part, i) => i > 0 && part.includes("--background:"))!;
  return tokens(block.slice(0, block.indexOf("\n  }")), /--([\w-]+):\s*([\d.]+) ([\d.]+)% ([\d.]+)%;/g);
}

function phone(name: string): Tokens {
  const from = app.indexOf(`const ${name}`);
  return tokens(app.slice(from, app.indexOf("\n};", from)), /(\w+): "hsl\(([\d.]+), ([\d.]+)%, ([\d.]+)%\)"/g);
}

const tokens = (text: string, line: RegExp): Tokens =>
  Object.fromEntries([...text.matchAll(line)].map((m) => [m[1]!, [Number(m[2]), Number(m[3]), Number(m[4])] as const]));

type Rgb = [number, number, number];
const rgb = ([h, s, l]: readonly [number, number, number]): Rgb => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  return [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  }) as Rgb;
};
const over = (top: Rgb, under: Rgb, share: number) => top.map((c, i) => c * share + under[i]! * (1 - share)) as Rgb;
const light = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** The app's names for the site's tokens. */
const SAME: Record<string, string> = {
  background: "background", foreground: "foreground", card: "card", muted: "muted", mutedText: "muted-foreground",
  border: "border", input: "input", primary: "primary", onPrimary: "primary-foreground", soft: "primary-soft",
  onSoft: "primary-soft-foreground", link: "link", brand: "brand", onBrand: "brand-foreground",
  danger: "destructive", onDanger: "destructive-foreground", live: "live", onLive: "live-foreground",
  success: "success", warning: "warning", four: "four", onFour: "four-foreground", six: "six", onSix: "six-foreground",
  wicket: "wicket", onWicket: "wicket-foreground", extra: "extra", onExtra: "extra-foreground",
  series1: "series-1", series2: "series-2",
};

describe.each([[":root", "light"], [".dark", "dark"]])("the colours of %s", (selector, name) => {
  const site = web(selector);
  const at = (token: string) => rgb(site[token]!);

  it("are the same in the app", () => {
    const theirs = phone(name);
    expect(Object.fromEntries(Object.keys(SAME).map((k) => [k, theirs[k]]))).toEqual(
      Object.fromEntries(Object.entries(SAME).map(([k, token]) => [k, site[token]])),
    );
  });

  it("can be read on every surface they are used on", () => {
    const surfaces = ["background", "card", "popover", "muted", "secondary", "accent", "board"];
    const texts = ["foreground", "muted-foreground", "link"];
    const pairs = [
      ...texts.flatMap((t) => surfaces.map((s) => [t, s] as const)),
      ...["primary", "primary-soft", "destructive", "live", "four", "six", "wicket", "extra"].map((s) => [`${s}-foreground`, s] as const),
      ...["success", "warning", "destructive"].map((t) => [t, "card"] as const),
      ...["foreground", "muted-foreground", "link"].map((t) => [t, "primary-soft"] as const),
      ["board-foreground", "board"], ["board-muted", "board"], ["board-good", "board"], ["board-warn", "board"],
    ] as const;
    const poor = pairs.map(([t, s]) => [`${t} on ${s}`, contrast(at(t), at(s))] as const).filter(([, ratio]) => ratio < 4.5);
    expect(poor).toEqual([]);
  });

  it("can be read on their own tint (chips)", () => {
    const poor = ["success", "warning", "link"]
      .map((t) => [t, contrast(at(t), over(at(t), at("card"), 0.1))] as const)
      .filter(([, ratio]) => ratio < 4.5);
    expect(poor).toEqual([]);
  });

  it("show marks and lines of a chart on a card", () => {
    const poor = ["brand", "series-1", "series-2"].map((t) => [t, contrast(at(t), at("card"))] as const).filter(([, ratio]) => ratio < 3);
    expect(poor).toEqual([]);
  });
});

describe("the colours of the PDF reports", () => {
  it("are the light theme's", () => {
    const site = web(":root");
    const hex = (token: string) => `#${rgb(site[token]!).map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("")}`;
    expect(INK).toEqual(Object.fromEntries(Object.keys(INK).map((name) => [name, hex(SAME[name]!)])));
  });
});

describe("sunlight mode on a phone in the dark theme", () => {
  const block = css.slice(css.indexOf("@utility sunlight-mode {"));
  const over = tokens(block.slice(0, block.indexOf("color-scheme")), /--([\w-]+):\s*([\d.]+) ([\d.]+)% ([\d.]+)%;/g);
  const site = { ...web(".dark"), ...over };

  it("can be read: dark on white, whatever the theme left behind", () => {
    const texts = ["foreground", "muted-foreground", "link", "success", "warning", "destructive"];
    const poor = texts
      .flatMap((t) => ["background", "card", "muted", "primary-soft"].map((s) => [`${t} on ${s}`, contrast(rgb(site[t]!), rgb(site[s]!))] as const))
      .concat([["accent-foreground on accent", contrast(rgb(site["accent-foreground"]!), rgb(site.accent!))]])
      .filter(([, ratio]) => ratio < 4.5);
    expect(poor).toEqual([]);
    expect(contrast(rgb(site.ring!), rgb(site.card!))).toBeGreaterThan(3);
    expect(contrast(rgb(site.accent!), rgb(site.card!))).toBeLessThan(2);
  });
});

describe("a ball in the app", () => {
  const looks = [...read("mobile/src/ui/ball.tsx").matchAll(/(\w+): \{ bg: "(\w+)", fg: "(\w+)" \}/g)];

  it.each(["light", "dark", "sunlight"])("can be read, whatever came of it: %s", (name) => {
    const colours = { ...phone("light"), ...phone(name) };
    expect(looks.map(([, kind]) => kind)).toEqual(["dot", "run", "four", "six", "wicket", "extra"]);
    expect(looks.filter(([, , bg, fg]) => contrast(rgb(colours[bg!]!), rgb(colours[fg!]!)) < 4.5).map(([, kind]) => kind)).toEqual([]);
  });
});
