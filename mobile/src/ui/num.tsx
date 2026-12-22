import { T, type TProps } from "./text";

/**
 * A figure in a table's column. It grows less than other text: the columns
 * are only so wide, and a figure on two lines cannot be read.
 */
export const Num = ({ w = 34, style, ...rest }: TProps & { w?: number }) => (
  <T figures numberOfLines={1} maxFontSizeMultiplier={1.12} {...rest} style={[{ width: w, textAlign: "right" }, style]} />
);
