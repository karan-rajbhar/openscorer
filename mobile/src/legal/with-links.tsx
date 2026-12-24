import { go } from "@/ui/go";
import { T, type TProps } from "@/ui/text";
import { piecesOf } from "~/lib/legal/text";
import { writeToUs } from "./write-to-us";

/** Words of `~/lib/legal` with their links: to a page of the app, or a mail to us. */
export function WithLinks({ text, v = "body", ...rest }: TProps & { text: string }) {
  return (
    <T v={v} {...rest}>
      {piecesOf(text).map((piece, i) => (typeof piece === "string" ? piece : (
        <T key={i} v={v} c="link" accessibilityRole="link" onPress={() => (piece.to.startsWith("/") ? go(piece.to) : writeToUs())} style={{ textDecorationLine: "underline" }}>{piece.words}</T>
      )))}
    </T>
  );
}
