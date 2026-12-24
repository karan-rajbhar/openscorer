import { useState } from "react";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { T } from "@/ui/text";
import { abandonMatch } from "~/app/matches/mutations";
import type { Match } from "~/lib/match-types";
import { FOR_GOOD, missingChoices, noShowOf, type Missing } from "~/lib/no-show";
import { Back, useSend } from "./step";

/** A side did not turn up. Nothing opens the match again: first who is missing, then a button that names the winner. */
export function NoShow({ match }: { match: Match }) {
  const { busy, send } = useSend();
  const [missing, setMissing] = useState<Missing | "">("");
  const its = missing ? noShowOf(match, missing) : null;
  return (
    <>
      <Choices label="Which side is missing?" items={missingChoices(match)} value={missing} onChange={(v) => setMissing(v as Missing | "")} />
      {its ? <T c="muted" accessibilityLiveRegion="polite">{[its.result, its.means, FOR_GOOD].filter(Boolean).join(" ")}</T> : null}
      <Button testID="end-no-show" wide label={its?.yes ?? "Choose a side"} disabled={!its} busy={busy} onPress={() => its && void send(() => abandonMatch(match.id, its.params), its.done)} />
      <Back />
    </>
  );
}
