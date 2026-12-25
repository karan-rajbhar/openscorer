import { afterEach, beforeEach } from "vitest";
import {
  DEFAULT_OVERLAY_THEME,
  STANDARD_PALETTE,
} from "~/components/overlay/overlay-themes";
import { OVERLAY_PACKAGES } from "~/components/overlay/packages/registry";
import {
  OVERLAY_ELEMENTS,
  type BroadcastPackage,
  type OverlayElementProps,
  type PackageElements,
} from "~/components/overlay/packages/types";
import type {
  ActiveEventSting,
  ActiveLowerThirdStrap,
} from "~/components/overlay/types";
import type { Innings } from "~/lib/match-types";
import { PLAIN_PARTS } from "./plain-parts";

type Given = Partial<OverlayElementProps["scoreBug"]> & {
  innings?: Innings;
  strap?: ActiveLowerThirdStrap | null;
  sting?: ActiveEventSting;
  text?: string;
};

/** Every part says the score it was given, and the words. */
function Says({ state, innings, strap, sting, sponsorLine, text }: Given) {
  const { total_runs, total_wickets } = innings ?? state!;
  const words = [strap?.title, sting?.title, sponsorLine, text].filter(Boolean);
  return <p>{[`${total_runs}/${total_wickets}`, ...words].join(" ")}</p>;
}

const ELEMENTS = Object.fromEntries(
  OVERLAY_ELEMENTS.map((id) => [id, Says]),
) as unknown as PackageElements;

const SAYS: BroadcastPackage = {
  id: DEFAULT_OVERLAY_THEME,
  palette: ({ colours }) => ({
    ...STANDARD_PALETTE,
    ...(colours && { bar: colours.primary, accent: colours.accent }),
  }),
  parts: PLAIN_PARTS,
  elements: ELEMENTS,
};

/**
 * For tests of what stands around the looks (the stage, the pages): in place
 * of the look a stream starts with, one whose parts say what they are given.
 * How the real ones draw it is for their own tests. Any id that no look has
 * finds it too.
 */
export function withPlainLook(look = SAYS) {
  const real = OVERLAY_PACKAGES[DEFAULT_OVERLAY_THEME]!;
  beforeEach(() => {
    OVERLAY_PACKAGES[DEFAULT_OVERLAY_THEME] = look;
  });
  afterEach(() => {
    OVERLAY_PACKAGES[DEFAULT_OVERLAY_THEME] = real;
  });
}
