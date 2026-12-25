/**
 * Colours, type and corners of the site's design system
 * (`../src/styles/globals.css`, the `/design` page), light and dark. The
 * colours are the same to the digit: `src/styles/colours.test.ts` checks.
 */
import { createContext, useContext } from "react";
import { Appearance, AppState, DeviceEventEmitter, Platform, useColorScheme } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

const light = {
  background: "hsl(0, 0%, 98%)",
  foreground: "hsl(0, 0%, 13.3%)",
  card: "hsl(0, 0%, 100%)",
  muted: "hsl(0, 0%, 96.1%)",
  mutedText: "hsl(0, 0%, 42%)",
  border: "hsl(0, 0%, 91%)",
  run: "hsl(0, 0%, 91%)",
  input: "hsl(0, 0%, 82%)",
  primary: "hsl(0, 0%, 13.3%)",
  onPrimary: "hsl(0, 0%, 100%)",
  soft: "hsl(151.8, 43.6%, 92.4%)",
  onSoft: "hsl(156.4, 100%, 22.9%)",
  link: "hsl(156.4, 100%, 22.9%)",
  brand: "hsl(157.5, 100%, 29.8%)",
  onBrand: "hsl(0, 0%, 100%)",
  danger: "hsl(0, 72%, 45%)",
  onDanger: "hsl(0, 0%, 100%)",
  live: "hsl(0, 71.1%, 53.7%)",
  onLive: "hsl(0, 0%, 100%)",
  success: "hsl(156.4, 100%, 22.9%)",
  warning: "hsl(26, 90%, 32%)",
  four: "hsl(163, 94%, 24%)",
  onFour: "hsl(0, 0%, 100%)",
  six: "hsl(262, 69%, 50%)",
  onSix: "hsl(0, 0%, 100%)",
  wicket: "hsl(0, 71.1%, 53.7%)",
  onWicket: "hsl(0, 0%, 100%)",
  extra: "hsl(26, 90%, 32%)",
  onExtra: "hsl(0, 0%, 100%)",
  series1: "hsl(241, 51%, 47.6%)",
  series2: "hsl(17, 82%, 56.3%)",
  pitch: "hsl(40, 45%, 90%)",
  pitchEdge: "hsl(40, 30%, 72%)",
  shadow: "hsl(0, 0%, 0%)",
  scrim: "hsla(0, 0%, 0%, 0.45)",
};

export type Colors = typeof light;

const dark: Colors = {
  background: "hsl(0, 0%, 0%)",
  foreground: "hsl(0, 0%, 100%)",
  card: "hsl(0, 0%, 11.4%)",
  muted: "hsl(0, 0%, 16.9%)",
  mutedText: "hsl(0, 0%, 62.4%)",
  border: "hsl(0, 0%, 20%)",
  run: "hsl(0, 0%, 20%)",
  input: "hsl(0, 0%, 32%)",
  primary: "hsl(0, 0%, 100%)",
  onPrimary: "hsl(0, 0%, 13.3%)",
  soft: "hsl(126, 20%, 19%)",
  onSoft: "hsl(126.2, 66.3%, 62.7%)",
  link: "hsl(126.2, 66.3%, 62.7%)",
  brand: "hsl(126.2, 66.3%, 62.7%)",
  onBrand: "hsl(0, 0%, 8%)",
  danger: "hsl(0, 80%, 66%)",
  onDanger: "hsl(0, 60%, 10%)",
  live: "hsl(0, 71.1%, 53.7%)",
  onLive: "hsl(0, 0%, 100%)",
  success: "hsl(126.2, 66.3%, 62.7%)",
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
  pitch: "hsl(40, 16%, 26%)",
  pitchEdge: "hsl(40, 16%, 40%)",
  shadow: "hsl(0, 0%, 0%)",
  scrim: "hsla(0, 0%, 0%, 0.7)",
};

/** Black on white, for a screen read in full sun (`.sunlight-mode`). */
const sunlight: Colors = {
  ...light,
  background: "hsl(0, 0%, 100%)",
  foreground: "hsl(0, 0%, 0%)",
  muted: "hsl(0, 0%, 92%)",
  mutedText: "hsl(0, 0%, 12%)",
  border: "hsl(0, 0%, 0%)",
  run: "hsl(0, 0%, 80%)",
  input: "hsl(0, 0%, 0%)",
  primary: "hsl(0, 0%, 0%)",
  soft: "hsl(0, 0%, 90%)",
  onSoft: "hsl(0, 0%, 0%)",
  link: "hsl(0, 0%, 0%)",
  brand: "hsl(0, 0%, 0%)",
  danger: "hsl(0, 84%, 36%)",
};

/** "auto": as the phone is. */
export type Look = "auto" | "light" | "dark";

/** What was chosen for this app on this phone; read before the first page is drawn. */
const chosen = create<{ look: Look }>()(persist(() => ({ look: "auto" as Look }), { name: "openscorer-look", storage: createJSONStorage(() => localStorage) }));
export const useLook = (): Look => chosen((s) => s.look);

/** The whole app with its bars, keyboard and pickers, not only what we draw. */
export function setLook(look: Look): void {
  chosen.setState({ look });
  Appearance.setColorScheme(look);
}

const wear = () => {
  const { look } = chosen.getState();
  if (look !== "auto") Appearance.setColorScheme(look);
};
wear();
// Android starts every window as the phone is, and the app may outlive one.
AppState.addEventListener("change", (state) => {
  if (state === "active") wear();
});

/**
 * React Native keeps what it was told last, and no window hears of a change
 * while there is none: closed with Back by day, the app was still light at
 * night. So each window that comes to the front asks the phone again.
 */
const lookAgain = () => {
  if (chosen.getState().look !== "auto") return;
  const before = Appearance.getColorScheme();
  Appearance.setColorScheme("auto");
  const colorScheme = Appearance.getColorScheme();
  // What Android's own window would say: all that follows it hears it here too.
  if (colorScheme !== before) DeviceEventEmitter.emit("appearanceChanged", { colorScheme });
};
if (Platform.OS === "android") AppState.addEventListener("focus", lookAgain);

/** Everything inside is drawn for full sun, dark mode or not. */
const Sunlight = createContext(false);
export const SunlightColors = Sunlight.Provider;

/** Everything inside is light, dark mode or not: a picture is looked at on other phones. */
const Light = createContext(false);
export const LightColors = Light.Provider;

export function useColors(): Colors {
  const dim = useIsDark();
  return useContext(Sunlight) ? sunlight : dim ? dark : light;
}

export function useIsDark(): boolean {
  const dim = useColorScheme() === "dark";
  return !useContext(Light) && dim;
}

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
