import { Linking } from "react-native";
import { toast } from "@/bridge/toast";
import { go } from "@/ui/go";
import { T, type TProps } from "@/ui/text";
import { piecesOf } from "~/lib/legal/text";
import { writeToUs } from "./write-to-us";

/** To a page of the app, a mail to us; or a call or another site, which the phone opens. */
function follow({ words, to }: { words: string; to: string }) {
  if (to.startsWith("/")) go(to);
  else if (to.startsWith("mailto:")) writeToUs();
  else void Linking.openURL(to).catch(() => toast.error(`${words} could not be opened on this phone.`));
}

/** Words with their links, as `~/lib/legal` writes them. */
export function WithLinks({ text, v = "body", ...rest }: TProps & { text: string }) {
  return (
    <T v={v} {...rest}>
      {piecesOf(text).map((piece, i) => (typeof piece === "string" ? piece : (
        <T key={i} v={v} c="link" accessibilityRole="link" onPress={() => follow(piece)} style={{ textDecorationLine: "underline" }}>{piece.words}</T>
      )))}
    </T>
  );
}
