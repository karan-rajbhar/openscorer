import { Image } from "expo-image";
import { storedPicture } from "@/ui/avatar";
import { radius, useColors } from "@/ui/theme";

export const WIDE_HEIGHT = 104;

/** The wide picture over a club's name: the middle of it, whatever its shape. */
export function WidePicture({ url }: { url: string }) {
  const colors = useColors();
  return <Image source={storedPicture(url, 640)} contentFit="cover" transition={120} accessible={false} style={{ height: WIDE_HEIGHT, borderRadius: radius.lg, backgroundColor: colors.soft }} />;
}
