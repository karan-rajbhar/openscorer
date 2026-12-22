"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ui/button";
import { squarePhoto } from "~/lib/image-resize";

/** The photo a player means to save: a new one, none, or no change. */
export type PhotoChange =
  | { kind: "new"; file: File; preview: string }
  | { kind: "none" }
  | null;

/** The player's photo with Choose and Remove; saved with the form. */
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
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = change?.kind === "new" ? change.preview : null;

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const shown = change ? preview : currentUrl;

  const choose = async (file: File) => {
    setError(null);
    setReading(true);
    const photo = await squarePhoto(file);
    setReading(false);
    if (!photo) {
      setError("That picture could not be read. Choose a JPG or PNG.");
      return;
    }
    onChange({
      kind: "new",
      file: photo,
      preview: URL.createObjectURL(photo),
    });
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
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={disabled === true || reading}
          >
            {shown ? "Change photo" : "Add photo"}
          </Button>
          {shown && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setError(null);
                onChange(currentUrl ? { kind: "none" } : null);
              }}
              disabled={disabled === true || reading}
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
    </div>
  );
}
