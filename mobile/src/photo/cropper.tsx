import { Minus, Plus } from "lucide-react-native";
import { useRef, type ComponentRef, type Ref } from "react";
import { Image, View, type GestureResponderEvent } from "react-native";
import { play } from "@/bridge/haptics";
import { IconButton } from "@/ui/button";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { dragPhoto, MAX_ZOOM, minZoomOf, SHARP_PX, zoomOf, zoomPhoto, type Crop, type Point } from "~/lib/photo-crop";
import { staysClear, type Opened } from "./crop-box";

const STEP = 0.5;

/**
 * The photo under a round window: one finger moves it, two zoom, and the
 * buttons do for whoever cannot pinch. The same sums as the site's. `paper`:
 * the picture as it stands in the frame, without the window (`cutPicture`).
 */
export function Cropper({ picture, crop, side, paper, onChange }: { picture: Opened; crop: Crop; side: number; paper: Ref<ComponentRef<typeof View>>; onChange: (crop: Crop) => void }) {
  const colors = useColors();
  const start = useRef<{ crop: Crop; from: Point[] } | null>(null);
  // Nothing inside takes a touch, so each is told from the frame's own corner.
  const points = (e: GestureResponderEvent): Point[] =>
    e.nativeEvent.touches.slice(0, 2).map((t) => ({ x: t.locationX / side, y: t.locationY / side }));
  const begin = (e: GestureResponderEvent) => { start.current = { crop, from: points(e) }; };
  const move = (e: GestureResponderEvent) => {
    const to = points(e);
    const from = start.current;
    // A finger came or went: on from where the photo is now.
    if (!from || from.from.length !== to.length || to.length === 0) return begin(e);
    onChange(dragPhoto(picture, from.crop, from.from, to));
  };
  const zoom = zoomOf(picture, crop);
  const least = minZoomOf(picture);
  const by = (step: number) => { play("tick"); onChange(zoomPhoto(picture, crop, zoom + step)); };
  const scale = side / crop.size;
  const ring = side * 1.5;
  return (
    <View style={{ alignItems: "center", gap: 12 }}>
      <View
        testID="crop-frame"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={picture.whole ? "The crest in a circle" : "Your photo in a circle"}
        accessibilityHint="Swipe up or down to zoom"
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => by(e.nativeEvent.actionName === "increment" ? STEP : -STEP)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        // True: the sheet around it must not scroll away with the photo.
        onResponderGrant={(e) => { begin(e); return true; }}
        onResponderStart={begin}
        onResponderEnd={begin}
        onResponderMove={move}
        style={{ width: side, height: side, borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#fff" }}
      >
        <View pointerEvents="none" style={{ position: "absolute", width: side, height: side }}>
          <View ref={paper} collapsable={false} style={{ position: "absolute", width: side, height: side, overflow: "hidden", backgroundColor: staysClear(picture) ? undefined : "#fff" }}>
            {/* Not `expo-image`: a view with one in it cannot be drawn (`PictureFace`). */}
            <Image
              source={{ uri: picture.uri }}
              resizeMode="stretch"
              resizeMethod="scale"
              fadeDuration={0}
              style={{ position: "absolute", left: -crop.x * scale, top: -crop.y * scale, width: picture.width * scale, height: picture.height * scale }}
            />
          </View>
          <View style={{ position: "absolute", left: (side - ring) / 2, top: (side - ring) / 2, width: ring, height: ring, borderRadius: ring / 2, borderWidth: (ring - side) / 2 + 4, borderColor: "rgba(8, 9, 20, 0.55)" }} />
          <View style={{ position: "absolute", left: 4, top: 4, width: side - 8, height: side - 8, borderRadius: side / 2, borderWidth: 2, borderColor: "#fff" }} />
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <IconButton look="soft" icon={Minus} label="Zoom out" onPress={() => by(-STEP)} disabled={zoom <= least + 0.01} />
        <View style={{ width: 96, height: 6, borderRadius: 3, backgroundColor: colors.muted, overflow: "hidden" }}>
          <View style={{ width: `${Math.max(4, ((zoom - least) / (MAX_ZOOM - least)) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: colors.primary }} />
        </View>
        <IconButton look="soft" icon={Plus} label="Zoom in" onPress={() => by(STEP)} disabled={zoom >= MAX_ZOOM - 0.01} />
      </View>
      <T v="small" c="muted" center>{crop.size < SHARP_PX ? "This close, the photo may look soft." : "Drag to move it, pinch to zoom."}</T>
    </View>
  );
}
