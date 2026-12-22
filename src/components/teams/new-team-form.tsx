"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { distinctShortName } from "~/lib/utils";

/**
 * A new team by name, wherever a team is chosen: nobody is sent to another
 * page to make one first. Its short name follows the name until it is
 * typed, and is never one of `taken`.
 */
export function NewTeamForm({
  initialName,
  taken = [],
  onBack,
  onCreate,
}: {
  initialName: string;
  /** Short names already in use around it. */
  taken?: readonly (string | null | undefined)[];
  onBack?: () => void;
  /** Resolves to an error message, or null once the team is created. */
  onCreate: (name: string, shortName: string) => Promise<string | null>;
}) {
  const nameId = useId();
  const shortId = useId();
  const errorId = useId();
  const [name, setName] = useState(initialName.trim());
  // The short name follows the name until it is edited by hand.
  const [shortName, setShortName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveShort = shortName ?? distinctShortName(name, taken);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter a team name");
      return;
    }
    setSaving(true);
    setError(null);
    let failure: string | null;
    try {
      failure = await onCreate(name.trim(), effectiveShort.trim());
    } catch {
      failure = NETWORK_ERROR_MESSAGE;
    } finally {
      setSaving(false);
    }
    if (failure) setError(failure);
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <Label htmlFor={nameId}>Team name</Label>
        <Input
          id={nameId}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          placeholder="e.g. Hilltop Hawks"
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          className="mt-1.5"
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          autoFocus
        />
      </div>
      <div>
        <Label htmlFor={shortId}>Short name</Label>
        <Input
          id={shortId}
          value={effectiveShort}
          onChange={(e) => setShortName(e.target.value.toUpperCase())}
          maxLength={5}
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="done"
          className="mt-1.5 w-28 uppercase"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Shown on the scoreboard. Up to 5 letters.
        </p>
      </div>
      {error && (
        <p id={errorId} className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {onBack && (
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            className="h-11 flex-1"
            disabled={saving}
          >
            Back to list
          </Button>
        )}
        <Button type="submit" className="h-11 flex-1" disabled={saving}>
          {saving && (
            <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />
          )}
          Create team
        </Button>
      </div>
    </form>
  );
}
