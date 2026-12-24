import { useRef, useState } from "react";
import { Button } from "@/ui/button";
import type { FieldRef } from "@/ui/field";
import { T } from "@/ui/text";
import type { Mistake } from "./rules-words";

/** A field for an amount or a number. */
export const NUMBER = { keyboardType: "number-pad", selectTextOnFocus: true, maxLength: 14, returnKeyType: "done" } as const;

/**
 * What is typed in a sheet stays as typed. The rest of it follows what is
 * `stored`, or a save would put back what somebody else changed meanwhile.
 * Opened again, it begins anew.
 */
export function useSheetForm<Form extends object>(open: boolean, stored: Form) {
  const [now, setNow] = useState<{ open: boolean; typed: Partial<Form>; tried: boolean }>({ open, typed: {}, tried: false });
  if (now.open !== open) setNow(open ? { open, typed: {}, tried: false } : { ...now, open });
  const fields = useRef<Partial<Record<string, FieldRef | null>>>({});
  const goTo = (field: string | null) => fields.current[field ?? ""]?.focus();
  return {
    typed: { ...stored, ...now.typed },
    /** Half typed, an amount is not wrong yet: a mistake is said once it was to be saved. */
    tried: now.tried,
    set: (part: Partial<Form>) => setNow((n) => ({ ...n, typed: { ...n.typed, ...part } })),
    /** From here on what is wrong is said, beginning with the field it is about. */
    refuse: ({ field }: Mistake) => {
      setNow((n) => ({ ...n, tried: true }));
      goTo(field);
    },
    goTo,
    /** Keeps the way to a field, by its name. */
    hold: (field: string) => (f: FieldRef | null) => { fields.current[field] = f; },
  };
}

/** The key that saves. Over it, why it cannot just now, or what is `wrong` at none of the fields above. */
export const SaveFoot = ({ testID, why, wrong, busy, onSave }: { testID: string; why: string | null; wrong?: string | null; busy: boolean; onSave: () => void }) => (
  <>
    {why || wrong ? <T v="small" c={why ? "muted" : "danger"} accessibilityLiveRegion="polite">{why ?? wrong}</T> : null}
    <Button testID={testID} wide label={busy ? "Saving" : "Save"} busy={busy} disabled={why !== null} onPress={onSave} />
  </>
);
