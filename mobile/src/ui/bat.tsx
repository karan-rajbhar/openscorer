import Svg, { G, Rect } from "react-native-svg";

/** A cricket bat: coloured beside whoever faces, quiet beside the other. */
export function Bat({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <G rotation={45} origin="12, 12" fill={color}>
        <Rect x={10.8} y={-1.5} width={2.4} height={9} rx={1.2} />
        <Rect x={8.4} y={6.5} width={7.2} height={18} rx={2.6} />
      </G>
    </Svg>
  );
}
