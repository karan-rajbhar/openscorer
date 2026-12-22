"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { PhotoCropper, type PhotoOf } from "~/components/ds/photo-cropper";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { cropPhoto, openPhoto, type OpenPhoto } from "~/lib/image-resize";
import { middleCrop, wholeCrop, type Crop } from "~/lib/photo-crop";

/** A picture and the square of it in use (null: not positioned yet). */
export interface Positioned {
  photo: OpenPhoto;
  crop: Crop | null;
}

/**
 * Reads the pictures someone chooses, ready for `PhotoCropDialog`, and lets
 * go of them when the field closes. Null: the browser cannot read it;
 * "closed": the field went away meanwhile.
 */
export function useOpenPhoto(): (
  file: File,
  options?: { logo?: boolean },
) => Promise<OpenPhoto | "closed" | null> {
  const opened = useRef<string[] | null>(null);
  useEffect(() => {
    const urls: string[] = [];
    opened.current = urls;
    return () => {
      opened.current = null;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);
  return useCallback(async (file, options) => {
    const photo = await openPhoto(file, options);
    if (!photo) return null;
    if (!opened.current) {
      URL.revokeObjectURL(photo.url);
      return "closed";
    }
    opened.current.push(photo.url);
    return photo;
  }, []);
}

/** What to say about a picture the browser cannot read. */
export const UNREADABLE_PHOTO =
  "That picture could not be read. Choose a JPG or PNG.";

/**
 * Where positioning starts: a photograph fills the frame. A team's PNG or
 * WebP is nearly always a drawn logo, so all of it shows.
 */
function startOf(photo: OpenPhoto): Crop {
  return photo.whole && photo.blob.type !== "image/jpeg"
    ? wholeCrop(photo)
    : middleCrop(photo);
}

const TITLE: Record<PhotoOf, string> = {
  player: "Position your photo",
  team: "Position the team photo",
};

/** Positions the picture just chosen; nothing is uploaded from here. */
export function PhotoCropDialog({
  of = "player",
  editing,
  onCancel,
  onUse,
  returnFocus,
}: {
  of?: PhotoOf;
  editing: Positioned;
  onCancel: () => void;
  onUse: (file: File, crop: Crop) => void;
  /** Where the keyboard goes back to when this closes. */
  returnFocus: () => void;
}) {
  const { photo } = editing;
  const [crop, setCrop] = useState(() => editing.crop ?? startOf(photo));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const use = async () => {
    setBusy(true);
    setFailed(false);
    const file = await cropPhoto(photo, crop);
    setBusy(false);
    if (file) onUse(file, crop);
    else setFailed(true);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent
        className="max-w-md"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-lg">{TITLE[of]}</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Below is how others will see it.
          </DialogDescription>
        </DialogHeader>
        <PhotoCropper image={photo} crop={crop} onChange={setCrop} of={of} />
        {failed && (
          <p role="alert" className="text-xs text-destructive">
            The photo could not be prepared. Try again or choose another.
          </p>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button type="button" onClick={() => void use()} disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Use photo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
