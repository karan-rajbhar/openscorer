"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ui/button";
import { openPhoto } from "~/lib/image-resize";
import { PhotoCropDialog, type Positioned } from "./photo-crop-dialog";

/** The photo a player means to save: a new one, none, or no change. */
export type PhotoChange =
  | { kind: "new"; file: File; preview: string }
  | { kind: "none" }
  | null;

/**
 * The player's photo with Choose and Remove; saved with the form. A chosen
 * picture is positioned first (`PhotoCropDialog`), and Adjust opens that
 * again until the form is saved.
 */
export function PhotoField({
  name,
  currentUrl,
  change,
  onChange,
  disabled,
}: {
  name: string;
  currentUrl: string | null;
  change: PhotoChange;
  onChange: (change: PhotoChange) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Positioned | null>(null);
  const [used, setUsed] = useState<Positioned | null>(null);
  /** Pictures read so far; null once this has closed. */
  const opened = useRef<string[] | null>(null);
  const preview = change?.kind === "new" ? change.preview : null;

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(() => {
    const urls: string[] = [];
    opened.current = urls;
    return () => {
      opened.current = null;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  const shown = change ? preview : currentUrl;
  const off = disabled === true || reading;

  const choose = async (file: File) => {
    setError(null);
    setReading(true);
    const photo = await openPhoto(file);
    setReading(false);
    if (!photo) {
      setError("That picture could not be read. Choose a JPG or PNG.");
      return;
    }
    if (!opened.current) {
      // Closed while the picture was being read.
      URL.revokeObjectURL(photo.url);
      return;
    }
    opened.current.push(photo.url);
    setEditing({ photo, crop: null });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-4">
        <Avatar name={name || "Player"} src={shown} size="xl" />
        <div className="flex min-w-0 flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Profile photo"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void choose(file);
              e.target.value = "";
            }}
          />
          <Button
            ref={chooseRef}
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={off}
          >
            {shown ? "Change photo" : "Add photo"}
          </Button>
          {change?.kind === "new" && used && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(used)}
              disabled={off}
            >
              Adjust
            </Button>
          )}
          {shown && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setError(null);
                onChange(currentUrl ? { kind: "none" } : null);
              }}
              disabled={off}
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {editing && (
        <PhotoCropDialog
          key={editing.photo.url}
          editing={editing}
          onCancel={() => setEditing(null)}
          onUse={(file, crop) => {
            onChange({ kind: "new", file, preview: URL.createObjectURL(file) });
            setUsed({ photo: editing.photo, crop });
            setEditing(null);
          }}
          returnFocus={() => chooseRef.current?.focus()}
        />
      )}
    </div>
  );
}
