import { Image } from "expo-image";
import { createContext, useContext, useId, useLayoutEffect, useState } from "react";
import { Image as PlainImage, View, type ImageStyle, type ViewStyle } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { crestLetters } from "~/lib/crest-letters";
import { initialsOf } from "~/lib/utils";
import { mayBeClear, pictureSource } from "./picture-source";
import { T } from "./text";
import { radius, useColors, useIsDark } from "./theme";

export const storedPicture = (url: string, size: number) => pictureSource(SITE_URL, url, size);

interface FaceProps {
  name: string;
  /** The code of a team or club. */
  short?: string | null;
  url?: string | null;
  size: number;
  /** A person. */
  round?: boolean;
}

/**
 * A photo covers its letters. A logo takes their place, and is shown whole:
 * it may be see-through, or wide. As on the site it stands bare in the light,
 * and on white in the dark, where a dark one would be lost.
 */
function useFace({ url, size, round }: Omit<FaceProps, "name" | "short">) {
  const colors = useColors();
  const onWhite = useIsDark() && !round && url != null && mayBeClear(url);
  const [there, setThere] = useState<string | null>(null);
  const bare = !round && url != null && there === url;
  const edge = onWhite ? Math.round(size * 0.08) : 0;
  const box: ViewStyle = {
    width: size,
    height: size,
    borderRadius: round ? size / 2 : Math.min(radius.md, size * 0.28),
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: bare ? (onWhite ? "#fff" : undefined) : colors.soft,
  };
  const image: ImageStyle = { position: "absolute", left: edge, top: edge, width: size - 2 * edge, height: size - 2 * edge };
  return { box, image, letters: !bare, onLoad: round ? undefined : () => setThere(url ?? null) };
}

const Letters = ({ name, short, size, round, still }: FaceProps & { still?: boolean }) => (
  <T c="onSoft" allowFontScaling={!still} maxFontSizeMultiplier={1} style={{ fontSize: size * 0.36, lineHeight: size * 0.5 }}>
    {round ? initialsOf(name, 2) : crestLetters(name, short)}
  </T>
);

function Picture({ name, short, url, size, round }: FaceProps) {
  const face = useFace({ url, size, round });
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={face.box}>
      {face.letters ? <Letters name={name} short={short} size={size} round={round} /> : null}
      {url ? (
        <Image source={storedPicture(url, size)} contentFit={round ? "cover" : "contain"} transition={120} recyclingKey={url} onLoad={face.onLoad} style={face.image} />
      ) : null}
    </View>
  );
}

/** Told of each photo of a picture that is on its way; what it gives back is called once that is here, or will not come. */
const Coming = createContext<((photo: string) => () => void) | null>(null);
export const PhotosComing = Coming.Provider;

/**
 * The same, inside a view that is made a picture itself: `expo-image` keeps
 * its pictures in the graphics memory of an Android phone, and a view with
 * one of those in it cannot be.
 */
export function PictureFace({ name, short, url, size, round }: FaceProps) {
  const face = useFace({ url, size, round });
  const [photo, setPhoto] = useState<"coming" | "here" | "missing">("coming");
  const id = useId();
  const tell = useContext(Coming);
  const coming = Boolean(url) && photo === "coming";
  useLayoutEffect(() => (coming ? tell?.(id) : undefined), [coming, tell, id]);
  return (
    <View style={face.box}>
      {face.letters ? <Letters still name={name} short={short} size={size} round={round} /> : null}
      {url && photo !== "missing" ? (
        <PlainImage source={storedPicture(url, size)} fadeDuration={0} resizeMode={round ? "cover" : "contain"} onLoad={() => { setPhoto("here"); face.onLoad?.(); }} onError={() => setPhoto("missing")} style={face.image} />
      ) : null}
    </View>
  );
}

export const Avatar = ({ name, url, size = 40 }: { name: string; url?: string | null; size?: number }) => (
  <Picture name={name} url={url} size={size} round />
);

/** A team's or club's crest: rounded, not a circle. */
export const Crest = ({ name, short, url, size = 40 }: { name: string; short?: string | null; url?: string | null; size?: number }) => (
  <Picture name={name} short={short} url={url} size={size} />
);
