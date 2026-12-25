"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { rescheduleMatches } from "~/app/matches/reschedule";
import {
  ChoiceGroup,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { Segmented } from "~/components/ds/tabs";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { AMOUNTS, OTHER, useLater, WAYS } from "~/lib/hooks/useLater";
import { useWhen } from "~/lib/hooks/useWhen";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { matchCount } from "~/lib/timetable";
import {
  againMoves,
  daysToCome,
  presentWhen,
  toPlanAgain,
  type MatchMove,
  type PlannedMatch,
} from "~/lib/timetable-moves";
import { toSend, type CupToPlan } from "~/lib/timetable-page";
import { WhenFields } from "./when-fields";

interface TimesOf {
  tournament: { id: string; name: string };
  matches: readonly PlannedMatch[];
  cup: CupToPlan;
}

/** How either part is saved. */
interface Saving {
  pending: boolean;
  error: string | null;
  onError: (error: string) => void;
  save: (moves: MatchMove[]) => void;
}

/** What went wrong, and the two keys. */
function Foot({
  label,
  disabled = false,
  onSave,
  pending,
  error,
}: Pick<Saving, "pending" | "error"> & {
  label: string;
  disabled?: boolean;
  onSave: () => void;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter className="gap-2 sm:gap-0">
        <DialogClose asChild>
          <Button variant="outline" disabled={pending}>
            Cancel
          </Button>
        </DialogClose>
        <Button onClick={onSave} disabled={disabled || pending}>
          {pending && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {label}
        </Button>
      </DialogFooter>
    </>
  );
}

/** A day that runs late: what is marked in the list moves, and says to when. */
function Later({ matches, save, ...foot }: Saving & Pick<TimesOf, "matches">) {
  const it = useLater(matches);
  return (
    <>
      {it.days.length > 1 && (
        <Field label="Day">
          {(control) => (
            <Select value={it.day} onValueChange={it.chooseDay}>
              <SelectTrigger {...control}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {it.days.map((day) => (
                  <SelectItem key={day} value={day}>
                    {day}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <ChoiceGroup
        legend="Later or earlier"
        name="way"
        options={WAYS}
        value={it.way}
        onChange={it.setWay}
      />
      <ChoiceGroup
        legend="By how much"
        name="amount"
        options={AMOUNTS.map(({ value, label }) => ({
          value: String(value),
          label,
        }))}
        value={it.amount === null ? null : String(it.amount)}
        onChange={(amount) => it.setAmount(Number(amount))}
      />
      {it.amount === OTHER && (
        <Field label="Minutes">
          {(control) => (
            <Input
              {...control}
              autoFocus
              inputMode="numeric"
              maxLength={3}
              value={it.typed}
              onChange={(e) => it.type(e.target.value)}
            />
          )}
        </Field>
      )}
      <div className="space-y-2">
        {it.rows.length > 1 && (
          <p className="text-sm text-muted-foreground">
            Choose a match to move only that one and those after it.
          </p>
        )}
        <ListCard className="max-h-72 overflow-y-auto">
          {it.rows.map((row) => (
            <ListRow
              key={row.id}
              title={
                <span className="whitespace-normal wrap-anywhere">
                  {row.title}
                </span>
              }
              subtitle={row.note}
              selected={row.moves}
              pressed={row.moves}
              onClick={() => it.startFrom(row.id)}
            />
          ))}
        </ListCard>
      </div>
      <Foot
        {...foot}
        label={it.label ?? "Choose by how much"}
        disabled={!it.label}
        onSave={() => save(it.moves)}
      />
    </>
  );
}

/** All that is left planned again, as matches are planned when they are made. */
function PlanAgain({
  matches,
  cup,
  save,
  onError,
  ...foot
}: Saving & Pick<TimesOf, "matches" | "cup">) {
  const left = daysToCome(matches).flat();
  const { when, choose } = useWhen(presentWhen(left, cup));
  const plan = () => {
    const sent = toSend(when);
    if (sent.missing !== undefined) onError(sent.missing);
    else save(againMoves(left, sent.at, sent.plan));
  };
  return (
    <>
      <p className="text-sm text-muted-foreground">
        For all that have not begun. Who plays whom stays as it is.
      </p>
      <WhenFields value={when} onChange={choose} toPlan={toPlanAgain(left)} />
      <Foot {...foot} label={`Move ${matchCount(left.length)}`} onSave={plan} />
    </>
  );
}

const PARTS = [
  { value: "later", label: "Later" },
  { value: "again", label: "Plan again" },
] as const;

/** The times of a tournament's matches to come, for its organisers. */
export function TimesDialog({ tournament, matches, cup }: TimesOf) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState<(typeof PARTS)[number]["value"]>("later");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const show = (next: typeof part) => {
    setPart(next);
    setError(null);
  };
  const openDialog = (next: boolean) => {
    if (pending) return;
    show("later");
    setOpen(next);
  };
  const save = (moves: MatchMove[]) => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await rescheduleMatches(tournament.id, moves);
        // Also where only some of them went.
        router.refresh();
        if (res.error) {
          setError(res.error);
          return;
        }
        toast.success(`${matchCount(res.moved)} moved`);
        setOpen(false);
      } catch {
        setError(NETWORK_ERROR_MESSAGE);
      }
    });
  };
  const saving = { pending, error, onError: setError, save };

  return (
    <Dialog open={open} onOpenChange={openDialog}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          Times
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Times</DialogTitle>
          <DialogDescription>
            Move the matches of a day that runs late, or plan all that are left
            again.
          </DialogDescription>
        </DialogHeader>
        <Segmented
          label="What to do"
          options={PARTS}
          value={part}
          onChange={show}
        />
        {part === "later" ? (
          <Later {...saving} matches={matches} />
        ) : (
          <PlanAgain {...saving} matches={matches} cup={cup} />
        )}
      </DialogContent>
    </Dialog>
  );
}
