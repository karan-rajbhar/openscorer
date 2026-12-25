import { useState, type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { IN_SHEET, Swipe } from "@/ui/swipe";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { STREAM_TOOLS, TROUBLESHOOTING, type StreamToolId } from "~/lib/overlay/stream-help";
import { squaresPath } from "./code";

/** Dark on white with room around it, by night too: a camera asks for that. */
export const Code = ({ rows }: { rows: string[] }) => (
  <View accessible accessibilityRole="image" accessibilityLabel="The link as a code to scan" style={{ alignSelf: "center", width: "100%", maxWidth: 320, aspectRatio: 1, borderRadius: radius.md, overflow: "hidden", backgroundColor: "#ffffff" }}>
    <Svg width="100%" height="100%" viewBox={`-4 -4 ${rows.length + 8} ${rows.length + 8}`}><Path d={squaresPath(rows)} fill="#12151f" /></Svg>
  </View>
);

export const Step = ({ n, children }: { n: number; children: ReactNode }) => (
  <View accessible style={{ flexDirection: "row", gap: 10 }}>
    <T v="strong" c="muted" figures style={{ minWidth: 20 }}>{`${n}.`}</T>
    <T style={{ flex: 1 }}>{children}</T>
  </View>
);

/** What may look wrong with a streaming tool, and what helps. */
export const Trouble = ({ tool }: { tool: StreamToolId }) => (
  <>
    {TROUBLESHOOTING[tool].map(([problem, fix]) => (
      <View key={problem} accessible style={{ gap: 2 }}>
        <T v="strong">{problem}</T>
        <T c="muted">{fix}</T>
      </View>
    ))}
  </>
);

/** The steps with one tool, and what may go wrong there. */
export const HowTo = ({ tool }: { tool: StreamToolId }) => (
  <>
    {STREAM_TOOLS.find((t) => t.id === tool)!.steps.map((step, i) => <Step key={step} n={i + 1}>{step}</Step>)}
    <T v="heading" accessibilityRole="header" style={{ paddingTop: 8 }}>If something looks wrong</T>
    <Trouble tool={tool} />
  </>
);

const NAMES: Record<StreamToolId, string> = { prism: "PRISM", obs: "OBS", vmix: "vMix" };

/** The tools side by side in a sheet, and what is said of the one that is chosen. */
export function ByTool({ tools, of: Of }: { tools: StreamToolId[]; of: typeof HowTo }) {
  const [tool, setTool] = useState(tools[0]!);
  const names = tools.map((value) => ({ value, label: NAMES[value] }));
  return (
    <>
      <Segmented label="Streaming app" items={names} value={tool} onChange={setTool} />
      <Swipe items={names} value={tool} onChange={setTool} style={IN_SHEET}><Of tool={tool} /></Swipe>
    </>
  );
}
