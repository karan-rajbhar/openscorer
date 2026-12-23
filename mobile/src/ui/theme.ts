/**
 * Colours, type and corners of the site's design system
 * (`../src/styles/globals.css`, the `/design` page), light and dark.
 */
import { createContext, useContext } from "react";
import { Platform, useColorScheme } from "react-native";

const light = {
  background: "hsl(230, 40%, 98.5%)",
  foreground: "hsl(236, 45%, 12%)",
  card: "hsl(0, 0%, 100%)",
  muted: "hsl(230, 33%, 96%)",
  mutedText: "hsl(233, 12%, 40%)",
  border: "hsl(230, 25%, 91%)",
  input: "hsl(230, 20%, 85%)",
  primary: "hsl(241, 50%, 27%)",
  onPrimary: "hsl(0, 0%, 100%)",
  soft: "hsl(238, 85%, 95%)",
  onSoft: "hsl(241, 50%, 27%)",
  brand: "hsl(228, 55%, 40%)",
  board: "hsl(236, 80%, 96.5%)",
  boardLine: "hsl(236, 45%, 86%)",
  boardMuted: "hsl(233, 14%, 38%)",
  wash1: "hsl(342, 78%, 95%)",
  wash2: "hsl(246, 80%, 95.5%)",
  wash3: "hsl(228, 92%, 94.5%)",
  danger: "hsl(0, 72%, 45%)",
  onDanger: "hsl(0, 0%, 100%)",
  live: "hsl(0, 72%, 51%)",
  onLive: "hsl(0, 0%, 100%)",
  success: "hsl(142, 72%, 25%)",
  warning: "hsl(26, 90%, 32%)",
  four: "hsl(163, 94%, 24%)",
  onFour: "hsl(0, 0%, 100%)",
  six: "hsl(262, 69%, 50%)",
  onSix: "hsl(0, 0%, 100%)",
  wicket: "hsl(0, 72%, 51%)",
  onWicket: "hsl(0, 0%, 100%)",
  extra: "hsl(26, 90%, 32%)",
  onExtra: "hsl(0, 0%, 100%)",
  series1: "hsl(241, 51%, 47.6%)",
  series2: "hsl(17, 82%, 56.3%)",
  shadow: "hsl(236, 45%, 25%)",
  scrim: "hsla(236, 45%, 8%, 0.45)",
};

export type Colors = typeof light;

const dark: Colors = {
  background: "hsl(235, 38%, 7%)",
  foreground: "hsl(230, 40%, 95%)",
  card: "hsl(235, 30%, 11%)",
  muted: "hsl(235, 25%, 15%)",
  mutedText: "hsl(232, 16%, 70%)",
  border: "hsl(235, 22%, 19%)",
  input: "hsl(235, 20%, 25%)",
  primary: "hsl(238, 90%, 82%)",
  onPrimary: "hsl(241, 55%, 14%)",
  soft: "hsl(238, 40%, 20%)",
  onSoft: "hsl(238, 90%, 86%)",
  brand: "hsl(228, 60%, 62%)",
  board: "hsl(237, 35%, 14%)",
  boardLine: "hsl(235, 22%, 24%)",
  boardMuted: "hsl(232, 16%, 70%)",
  wash1: "hsl(330, 30%, 14%)",
  wash2: "hsl(250, 32%, 15%)",
  wash3: "hsl(228, 40%, 15%)",
  danger: "hsl(0, 80%, 66%)",
  onDanger: "hsl(0, 60%, 10%)",
  live: "hsl(0, 72%, 51%)",
  onLive: "hsl(0, 0%, 100%)",
  success: "hsl(142, 60%, 52%)",
  warning: "hsl(38, 92%, 58%)",
  four: "hsl(158, 64%, 52%)",
  onFour: "hsl(162, 80%, 8%)",
  six: "hsl(255, 92%, 76%)",
  onSix: "hsl(263, 70%, 12%)",
  wicket: "hsl(0, 85%, 70%)",
  onWicket: "hsl(0, 70%, 10%)",
  extra: "hsl(38, 92%, 58%)",
  onExtra: "hsl(30, 90%, 10%)",
  series1: "hsl(242, 64%, 66.1%)",
  series2: "hsl(18, 69%, 51.6%)",
  shadow: "hsl(235, 60%, 2%)",
  scrim: "hsla(235, 60%, 2%, 0.65)",
};

/** Black on white, for a screen read in full sun (`.sunlight-mode`). */
const sunlight: Colors = {
  ...light,
  background: "hsl(0, 0%, 100%)",
  foreground: "hsl(0, 0%, 0%)",
  muted: "hsl(0, 0%, 92%)",
  mutedText: "hsl(0, 0%, 12%)",
  border: "hsl(0, 0%, 0%)",
  input: "hsl(0, 0%, 0%)",
  primary: "hsl(0, 0%, 0%)",
  soft: "hsl(0, 0%, 90%)",
  onSoft: "hsl(0, 0%, 0%)",
  board: "hsl(0, 0%, 100%)",
  boardLine: "hsl(0, 0%, 0%)",
  boardMuted: "hsl(0, 0%, 12%)",
  danger: "hsl(0, 84%, 36%)",
};

/** Everything inside is drawn for full sun, dark mode or not. */
const Sunlight = createContext(false);
export const SunlightColors = Sunlight.Provider;

export function useColors(): Colors {
  const dim = useColorScheme() === "dark";
  return useContext(Sunlight) ? sunlight : dim ? dark : light;
}

export const useIsDark = (): boolean => useColorScheme() === "dark";

/** `color` seen through: `alpha("hsl(0, 0%, 0%)", 0.1)`. */
export const alpha = (color: string, a: number): string =>
  color.replace(/^hsl\((.*)\)$/, `hsla($1, ${a})`);

/** Android knows a font by its file, iOS by the name inside it. */
const face = (weight: string, name: string) =>
  Platform.select({ ios: `Urbanist-${name}`, default: `Urbanist_${weight}${name}` });

export const font = {
  medium: face("500", "Medium"),
  semibold: face("600", "SemiBold"),
  bold: face("700", "Bold"),
  extrabold: face("800", "ExtraBold"),
};

export const radius = { sm: 10, md: 14, lg: 20, full: 999 };

/** The least a finger needs. */
export const TOUCH = 48;
