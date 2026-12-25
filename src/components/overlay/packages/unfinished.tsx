import { PLAIN_PARTS } from "~/test/plain-parts";
import { STANDARD_PALETTE } from "../overlay-themes";
import { PIECES } from "./pieces";
import { SAFE } from "./shared";
import type { BroadcastPackage } from "./types";

/** Stands in for a look that is being built: its folder replaces this. */
export const unfinished = (id: string): BroadcastPackage => ({
  id,
  palette: ({ colours }) => ({ ...STANDARD_PALETTE, ...(colours && { bar: colours.primary, accent: colours.accent }) }),
  parts: PLAIN_PARTS,
  elements: {
    ...PIECES,
    scoreBug: ({ state, sponsorLine }) => (
      <p style={{ position: "fixed", left: SAFE.x, bottom: SAFE.y, fontSize: 40, color: "#fff", background: "#11132c", padding: 12 }}>
        {state.batting_team_name} {state.total_runs}-{state.total_wickets} {sponsorLine}
      </p>
    ),
    sting: ({ sting }) => <p style={{ position: "fixed", left: SAFE.x, top: 300, fontSize: 200 }}>{sting.title}</p>,
    matchIntro: ({ state }) => (
      <p style={{ position: "fixed", left: SAFE.x, top: 300, fontSize: 80 }}>
        {state.team1_name} v {state.team2_name}
      </p>
    ),
    sponsors: ({ sponsor }) => <p style={{ position: "fixed", right: SAFE.x, top: SAFE.y, fontSize: 40 }}>{sponsor.name}</p>,
    ticker: ({ text }) => <p style={{ position: "fixed", left: 0, bottom: 0, fontSize: 24 }}>{text}</p>,
  },
});
