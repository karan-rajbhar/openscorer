"use client";

import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { removeTeamLogo, updateTeamLogo } from "~/app/teams/actions";
import {
  PhotoCropDialog,
  UNREADABLE_PHOTO,
  useOpenPhoto,
  type Positioned,
} from "~/components/ds/photo-crop-dialog";
import { TeamLogo } from "~/components/teams/team-logo";
import { Button } from "~/components/ui/button";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

interface TeamLogoEditorProps {
  teamId: string;
  teamName: string;
  shortName?: string | null;
  logoUrl?: string | null;
}

/**
 * The team's photo or logo, saved as soon as it is chosen. The picture is
 * positioned first, over previews of the places it shows; Adjust opens that
 * again. An SVG is a drawn logo without a size of its own: it is saved as
 * it is.
 */
export function TeamLogoEditor({
  teamId,
  teamName,
  shortName,
  logoUrl,
}: TeamLogoEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState(logoUrl ?? null);
  const [editing, setEditing] = useState<Positioned | null>(null);
  const [used, setUsed] = useState<Positioned | null>(null);
  const openPhoto = useOpenPhoto();

  /** Runs a save; false when it did not go through (and has said why). */
  const attempt = async (
    save: () => Promise<{ error: string | null }>,
    done: string,
  ): Promise<boolean> => {
    setSaving(true);
    try {
      const { error } = await save();
      if (error) toast.error(error);
      else toast.success(done);
      return !error;
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const upload = (file: File) =>
    attempt(async () => {
      const { data, error } = await updateTeamLogo(teamId, file);
      if (data) setCurrent(data);
      return { error: data ? null : (error ?? "Could not upload the photo") };
    }, "Team photo updated");

  const choose = async (file: File) => {
    if (file.type === "image/svg+xml") {
      if (await upload(file)) setUsed(null);
      return;
    }
    setSaving(true);
    const photo = await openPhoto(file, { logo: true });
    if (photo === "closed") return;
    setSaving(false);
    if (photo) setEditing({ photo, crop: null });
    else toast.error(UNREADABLE_PHOTO);
  };

  const use = async (file: File, next: Positioned) => {
    setEditing(null);
    if (await upload(file)) setUsed(next);
    // Not saved: back to where they were, so nothing is positioned twice.
    else setEditing(next);
  };

  const remove = async () => {
    if (!(await attempt(() => removeTeamLogo(teamId), "Team photo removed"))) {
      return;
    }
    setCurrent(null);
    setUsed(null);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative">
        <TeamLogo
          name={teamName}
          shortName={shortName}
          logoUrl={current}
          className="h-20 w-20 rounded-full text-xl shadow-soft ring-4 ring-card sm:h-24 sm:w-24 sm:text-2xl"
        />
        {saving && (
          <span
            role="status"
            className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70"
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span className="sr-only">Saving the team photo</span>
          </span>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        aria-label="Team photo"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void choose(file);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          ref={chooseRef}
          type="button"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={saving}
        >
          {current ? "Change photo" : "Add photo"}
        </Button>
        {current && used && (
          <Button
            type="button"
            variant="outline"
            onClick={() => setEditing(used)}
            disabled={saving}
          >
            Adjust
          </Button>
        )}
        {current && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => void remove()}
            disabled={saving}
          >
            Remove
          </Button>
        )}
      </div>
      {editing && (
        <PhotoCropDialog
          key={editing.photo.url}
          of="team"
          editing={editing}
          onCancel={() => setEditing(null)}
          onUse={(file, crop) =>
            void use(file, { photo: editing.photo, crop })
          }
          returnFocus={() => chooseRef.current?.focus()}
        />
      )}
    </div>
  );
}
