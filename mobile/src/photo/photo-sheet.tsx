import * as ImagePicker from "expo-image-picker";
import { Camera, Images, Trash2 } from "lucide-react-native";
import { useEffect, useEffectEvent, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Linking, useWindowDimensions, View } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { useColors } from "@/ui/theme";
import { middleCrop, wholeCrop, type Crop } from "~/lib/photo-crop";
import { staysClear, type Opened } from "./crop-box";
import { Cropper } from "./cropper";
import { cutPicture, openPicture, wholePicture, type Cut } from "./picture";
import { WidePicture } from "./wide-picture";

interface PhotoSheetProps {
  open: boolean;
  onClose: () => void;
  /** A team's or a club's crest: a logo keeps its ends and what is see-through. */
  logo?: boolean;
  /** The picture over a club's name: nothing is cut off it, the page shows its middle. */
  wide?: boolean;
  hasPhoto: boolean;
  /** Saves it; what went wrong, or null. The sheet stays until it is saved. */
  onSave: (cut: Cut) => Promise<string | null>;
  onRemove: () => Promise<string | null>;
}

const NOT_OPENED = "That picture could not be opened. Try another one.";

const IN_CIRCLE = "What is in the circle is what everyone sees.";
const PHOTO = { it: "photo", title: "Your photo", place: "Place your photo", note: IN_CIRCLE, saved: "Photo saved", removed: "Photo removed" };
const CREST = { it: "crest", title: "Crest", place: "Place the crest", note: IN_CIRCLE, saved: "Crest saved", removed: "Crest removed" };
const WIDE = { it: "picture", title: "Wide picture", place: "Wide picture", note: "This much of it stands over the club's name.", saved: "Picture saved", removed: "Picture removed" };

const PICK: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };

async function askForCamera(): Promise<boolean> {
  const { granted, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();
  if (granted) return true;
  if (canAskAgain) toast.error("Allow the camera to take a photo.");
  else toast.error("The camera is off for OpenScorer", { action: { label: "Settings", onClick: () => void Linking.openSettings() } });
  return false;
}

/** Take or choose a photo, put it in its circle, save it: one sheet from start to end. */
export function PhotoSheet({ open, onClose, logo = false, wide = false, hasPhoto, onSave, onRemove }: PhotoSheetProps) {
  const colors = useColors();
  const paper = useRef<ComponentRef<typeof View>>(null);
  const words = wide ? WIDE : logo ? CREST : PHOTO;
  const { width } = useWindowDimensions();
  const [placed, setPlaced] = useState<{ picture: Opened; crop: Crop } | null>(null);
  const [busy, setBusy] = useState<null | "opening" | "saving" | "removing">(null);
  const close = () => {
    if (busy === "saving" || busy === "removing") return;
    setPlaced(null);
    onClose();
  };
  const during = async (what: NonNullable<typeof busy>, failed: string, work: () => Promise<string | null>) => {
    setBusy(what);
    const problem = await work().catch(() => failed);
    setBusy(null);
    if (problem) toast.error(problem);
    return !problem;
  };
  const place = async (chosen: ImagePicker.ImagePickerAsset) => {
    const picture = await openPicture(chosen, logo || wide);
    // A photograph fills the frame; a see-through logo is drawn, and starts with all of it in sight.
    setPlaced({ picture, crop: staysClear(picture) ? wholeCrop(picture) : middleCrop(picture) });
    return null;
  };
  // Android may close the app for the memory its camera needs. The photo then
  // waits to be asked for, once. It does not say what it was for: this is
  // where one was wanted again, and another can be chosen.
  const placeLost = useEffectEvent((lost: Awaited<ReturnType<typeof ImagePicker.getPendingResultAsync>>) => {
    const photo = lost && "assets" in lost ? lost.assets?.[0] : null;
    if (photo) void during("opening", NOT_OPENED, () => place(photo));
  });
  useEffect(() => {
    if (open) ImagePicker.getPendingResultAsync().then((lost) => placeLost(lost), () => undefined);
  }, [open]);
  const pick = (from: "camera" | "gallery") =>
    during("opening", NOT_OPENED, async () => {
      if (from === "camera" && !(await askForCamera())) return null;
      const answer = await (from === "camera" ? ImagePicker.launchCameraAsync(PICK) : ImagePicker.launchImageLibraryAsync(PICK));
      const chosen = answer.assets?.[0];
      return chosen ? place(chosen) : null;
    });
  const done = (said: string) => {
    play("sent");
    toast.success(said);
    setPlaced(null);
    onClose();
  };
  const save = async () => {
    if (!placed) return;
    if (await during("saving", `Could not save the ${words.it}. Try again.`, async () => onSave(await (wide ? wholePicture(placed.picture) : cutPicture(placed.picture, placed.crop, paper))))) done(words.saved);
  };
  const remove = async () => {
    if (await during("removing", `Could not remove the ${words.it}. Try again.`, onRemove)) done(words.removed);
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      byTop={Boolean(placed)}
      title={placed ? words.place : words.title}
      note={placed ? words.note : null}
      footer={placed ? (
        <>
          <Button testID="save-photo" wide label={`Save the ${words.it}`} busy={busy === "saving"} onPress={() => void save()} />
          <Button wide look="ghost" label="Choose another" disabled={busy === "saving"} onPress={() => setPlaced(null)} />
        </>
      ) : undefined}
    >
      {placed && wide ? <WidePicture url={placed.picture.uri} /> : placed ? (
        <View pointerEvents={busy === "saving" ? "none" : "auto"}>
          <Cropper picture={placed.picture} crop={placed.crop} side={Math.min(width - 32, 340)} paper={paper} onChange={(crop) => setPlaced((p) => p && { ...p, crop })} />
        </View>
      ) : (
        <List>
          <Row testID="photo-camera" icon={Camera} title="Take a photo" disabled={busy !== null} onPress={() => void pick("camera")} />
          <Row testID="photo-gallery" icon={Images} title="Choose from your photos" disabled={busy !== null} end={busy === "opening" ? <ActivityIndicator color={colors.brand} /> : undefined} onPress={() => void pick("gallery")} />
          {hasPhoto ? <Row testID="photo-remove" danger icon={Trash2} title={`Remove the ${words.it}`} disabled={busy !== null} end={busy === "removing" ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={() => void remove()} /> : null}
        </List>
      )}
    </Sheet>
  );
}
