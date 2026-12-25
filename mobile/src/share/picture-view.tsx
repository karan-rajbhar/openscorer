import { Image as ImageIcon, Link2, MessageSquareText } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Share, useWindowDimensions, View } from "react-native";
import { once, useUnderWay } from "@/data/under-way";
import { P } from "@/matches/score-picture";
import { PhotosComing } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { useSheetUp } from "@/ui/sheet";
import { LightColors, radius, useColors } from "@/ui/theme";
import { MAX_PIXELS } from "~/components/auction/squads-share-layout";
import { sendPicture } from "./send-picture";

/** So long a picture waits for a photo that is on its way; and how often it looks. */
const WAIT_MS = 2_500;
const LOOK_MS = 50;
const pause = (ms: number) => new Promise((go) => { setTimeout(go, ms); });

interface PictureOf {
  /** In the share sheet, and as the name of its file: "the sale". */
  called: string;
  /** What is on it, for who cannot see it. */
  says: string;
  /** Goes as "the link", and in the place of a picture that cannot be made. */
  message: string;
  /** The message says all that is on the picture. */
  inWords?: boolean;
  width: number;
  foot?: string | null;
  onClose: () => void;
  children: ReactNode;
}

/** A picture for the group, in a sheet: all of it in sight, as it will be sent. */
export function PictureView({ called, says, message, inWords, width, foot, onClose, children }: PictureOf) {
  const colors = useColors();
  const phone = useWindowDimensions();
  const picture = useRef<ComponentRef<typeof View>>(null);
  const [tall, setTall] = useState(0);
  const coming = useRef(new Set<string>());
  const busy = useUnderWay((all) => all.picture);
  const up = useSheetUp();
  const there = useRef(false);
  useEffect(() => {
    there.current = up;
    return () => { there.current = false; };
  }, [up]);

  const scale = Math.min(1, (Math.min(phone.width, 640) - 32) / width, tall ? (phone.height * 0.55) / tall : 1);
  // Laid out smaller where a phone could not draw it in one piece.
  const less = tall ? Math.min(1, Math.sqrt(MAX_PIXELS / (width * tall)) / phone.scale) : 1;

  const link = async () => { await Share.share({ message }); };
  const draw = async () => {
    for (let ms = 0; coming.current.size > 0 && ms < WAIT_MS; ms += LOOK_MS) await pause(LOOK_MS);
    // One that has just come is on the screen by then.
    await pause(LOOK_MS);
    // Whoever has closed it wants nothing sent.
    if (there.current) await sendPicture(picture, called, link);
  };
  // Closed only when it is sent: an iPhone's share sheet stands on this one.
  const send = (what: string, work: () => Promise<void>) => {
    void once("picture", what, () => work().catch(() => undefined).then(() => { if (there.current) onClose(); }));
  };
  return (
    <>
      <View accessible accessibilityRole="image" accessibilityLabel={says} style={{ alignSelf: "center", width: width * scale + 2, height: tall * scale + 2, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
        <View style={{ position: "absolute", top: 0, left: 0, transformOrigin: "top left", transform: [{ scale: scale / less }] }}>
          <View ref={picture} collapsable={false} style={{ width: width * less, height: tall * less, overflow: "hidden" }}>
            <View onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={{ position: "absolute", top: 0, left: 0, width, transformOrigin: "top left", transform: [{ scale: less }] }}>
              <LightColors value>
                <PhotosComing value={(photo) => { coming.current.add(photo); return () => void coming.current.delete(photo); }}>
                  <Paper foot={foot}>{children}</Paper>
                </PhotosComing>
              </LightColors>
            </View>
          </View>
        </View>
      </View>
      <Button testID="share-picture" wide icon={ImageIcon} label="Share the picture" busy={busy === "picture"} disabled={busy !== undefined} onPress={() => send("picture", draw)} />
      <Button testID="share-link" wide look="outline" icon={inWords ? MessageSquareText : Link2} label={inWords ? "Share as text" : "Share the link"} disabled={busy !== undefined} onPress={() => send("link", link)} />
    </>
  );
}

function Paper({ foot, children }: Pick<PictureOf, "foot" | "children">) {
  const colors = useColors();
  return (
    <View style={{ padding: 14, gap: 12, backgroundColor: colors.background }}>
      {children}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 }}>
        <P v="tiny" c="muted" numberOfLines={1} style={{ flex: 1 }}>{foot}</P>
        <P v="tiny" c="link">openscorer.in</P>
      </View>
    </View>
  );
}
