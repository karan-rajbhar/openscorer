import { useTextScale } from "@/ui/text";

/** What the owner's and the auctioneer's docked keys have in common. */

export { useReadOut } from "../ui/read-out";

/**
 * By how much text is larger here than it is written: what has a fixed height
 * grows as much. For text that gets smaller to fit, count each line as 1 dp
 * more: Android makes a line whole pixels high, and in a box a fraction lower
 * the letters would shrink until they need a line less.
 */
export const useScale = () => Math.max(useTextScale(), 1);

/** For a key that does nothing now. Not none: taken away under a finger, the key would look held from then on. */
export const NO_RIPPLE = { android_ripple: { color: "transparent", foreground: true } };
