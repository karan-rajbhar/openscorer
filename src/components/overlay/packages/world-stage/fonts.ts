/** Mona Sans (OFL), one variable file: every weight, and its width from 75 to 125 percent. */
import { Mona_Sans } from "next/font/google";

export const monaSans = Mona_Sans({
  subsets: ["latin"],
  weight: "variable",
  axes: ["wdth"],
  variable: "--ws-font",
  display: "swap",
  preload: false,
});
