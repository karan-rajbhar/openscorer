"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { PhotoCropper } from "~/components/ds/photo-cropper";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { cropPhoto, type OpenPhoto } from "~/lib/image-resize";
import { middleCrop, type Crop } from "~/lib/photo-crop";

/** A picture and the square of it in use (null: not positioned yet). */
export interface Positioned {
  photo: OpenPhoto;
  crop: Crop | null;
}

/** Positions the picture just chosen; nothing is uploaded from here. */
export function PhotoCropDialog({
  editing,
  onCancel,
  onUse,
  returnFocus,
}: {
  editing: Positioned;
  onCancel: () => void;
  onUse: (file: File, crop: Crop) => void;
  /** Where the keyboard goes back to when this closes. */
  returnFocus: () => void;
}) {
  const { photo } = editing;
  const [crop, setCrop] = useState(() => editing.crop ?? middleCrop(photo));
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
          <DialogTitle className="text-lg">Position your photo</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Below is how others will see it.
          </DialogDescription>
        </DialogHeader>
        <PhotoCropper image={photo} crop={crop} onChange={setCrop} />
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
