import { Image } from "expo-image";
import { View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { initialsOf } from "~/lib/utils";
import { T } from "./text";
import { radius, useColors } from "./theme";

/** A stored picture, resized by the site's image service as its pages do. */
export function pictureUrl(url: string, size: number): string {
  if (!/^https?:/.test(url)) return url;
  const width = size <= 48 ? 128 : size <= 100 ? 256 : 640;
  return `${SITE_URL}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;
}

function Picture({ name, url, size, round }: { name: string; url?: string | null; size: number; round: boolean }) {
  const colors = useColors();
  const corner = round ? size / 2 : Math.min(radius.md, size * 0.28);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: corner, overflow: "hidden", backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}
    >
      <T c="onSoft" maxFontSizeMultiplier={1} style={{ fontSize: size * 0.36, lineHeight: size * 0.5 }}>
        {initialsOf(name, 2)}
      </T>
      {url ? (
        <Image
          source={{ uri: pictureUrl(url, size) }}
          contentFit="cover"
          transition={120}
          recyclingKey={url}
          style={{ position: "absolute", width: size, height: size }}
        />
      ) : null}
    </View>
  );
}

export const Avatar = ({ name, url, size = 40 }: { name: string; url?: string | null; size?: number }) => (
  <Picture name={name} url={url} size={size} round />
);

/** A team's or club's crest: rounded, not a circle. */
export const Crest = ({ name, short, url, size = 40 }: { name: string; short?: string | null; url?: string | null; size?: number }) => (
  <Picture name={short?.trim() || name} url={url} size={size} round={false} />
);
