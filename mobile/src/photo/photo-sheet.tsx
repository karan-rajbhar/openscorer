import * as ImagePicker from "expo-image-picker";
import { Camera, Images, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Linking, useWindowDimensions, View } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { middleCrop, type Crop } from "~/lib/photo-crop";
import { Cropper } from "./cropper";
import { cutPicture, openPicture, type Cut, type Opened } from "./picture";

interface PhotoSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  hasPhoto: boolean;
  /** Saves it; what went wrong, or null. The sheet stays until it is saved. */
  onSave: (cut: Cut) => Promise<string | null>;
  onRemove: () => Promise<string | null>;
}

const PICK: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };

async function askForCamera(): Promise<boolean> {
  const { granted, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();
  if (granted) return true;
  if (canAskAgain) toast.error("Allow the camera to take a photo.");
  else toast.error("The camera is off for Scorer", { action: { label: "Settings", onClick: () => void Linking.openSettings() } });
  return false;
}

/** Take or choose a photo, put it in its circle, save it: one sheet from start to end. */
export function PhotoSheet({ open, onClose, title, hasPhoto, onSave, onRemove }: PhotoSheetProps) {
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
  const pick = (from: "camera" | "gallery") =>
    during("opening", "That picture could not be opened. Try another one.", async () => {
      if (from === "camera" && !(await askForCamera())) return null;
      const answer = await (from === "camera" ? ImagePicker.launchCameraAsync(PICK) : ImagePicker.launchImageLibraryAsync(PICK));
      const chosen = answer.assets?.[0];
      if (!chosen) return null;
      const picture = await openPicture(chosen.uri, chosen);
      setPlaced({ picture, crop: middleCrop(picture) });
      return null;
    });
  const done = (said: string) => {
    play("sent");
    toast.success(said);
    setPlaced(null);
    onClose();
  };
  const save = async () => {
    if (!placed) return;
    if (await during("saving", "Could not save the photo. Try again.", async () => onSave(await cutPicture(placed.picture, placed.crop)))) done("Photo saved");
  };
  const remove = async () => {
    if (await during("removing", "Could not remove the photo. Try again.", onRemove)) done("Photo removed");
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      byTop={Boolean(placed)}
      title={placed ? "Place your photo" : title}
      note={placed ? "What is in the circle is what everyone sees." : null}
      footer={placed ? (
        <>
          <Button testID="save-photo" wide label="Save the photo" busy={busy === "saving"} onPress={() => void save()} />
          <Button wide look="ghost" label="Choose another" disabled={busy === "saving"} onPress={() => setPlaced(null)} />
        </>
      ) : undefined}
    >
      {placed ? (
        <View pointerEvents={busy === "saving" ? "none" : "auto"}>
          <Cropper picture={placed.picture} crop={placed.crop} side={Math.min(width - 32, 340)} onChange={(crop) => setPlaced((p) => p && { ...p, crop })} />
        </View>
      ) : (
        <List>
          <Row testID="photo-camera" icon={Camera} title="Take a photo" disabled={busy !== null} onPress={() => void pick("camera")} />
          <Row testID="photo-gallery" icon={Images} title="Choose from your photos" disabled={busy !== null} end={busy === "opening" ? <ActivityIndicator /> : undefined} onPress={() => void pick("gallery")} />
          {hasPhoto ? <Row testID="photo-remove" danger icon={Trash2} title="Remove the photo" disabled={busy !== null} end={busy === "removing" ? <ActivityIndicator /> : <View />} onPress={() => void remove()} /> : null}
        </List>
      )}
    </Sheet>
  );
}
