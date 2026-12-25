/** One family for everything: Archivo with its width axis, so that a long name gets narrower and is never squashed. */

import { Archivo } from "next/font/google";
import { packageFonts } from "../shared";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", preload: false, variable: "--font-gold" });

export const GOLD_FONTS = packageFonts({ display: archivo }, "'Arial Narrow', Arial, sans-serif");
