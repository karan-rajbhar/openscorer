"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, Loader2, Share2 } from "lucide-react";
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
import { InviteShare } from "~/components/invite-share";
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
import { useAsSent } from "~/lib/hooks/useAsSent";
import { AMOUNTS, OTHER, useLater, WAYS } from "~/lib/hooks/useLater";
import { useTimesToSend } from "~/lib/hooks/useTimesToSend";
import { useWhen } from "~/lib/hooks/useWhen";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { matchCount } from "~/lib/timetable";
import {
  againMoves,
  daysToCome,
  presentWhen,
  timesText,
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
        <Button
          onClick={onSave}
          disabled={disabled || pending}
          // "Move 12 matches 90 minutes earlier" takes two lines on a phone.
          className="h-auto min-h-10 whitespace-normal"
        >
          {pending && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {label}
        </Button>
      </DialogFooter>
    </>
  );
}

/** One of the days, where there is a choice. */
function DayField({
  days,
  day,
  onChange,
}: {
  days: string[];
  day: string;
  onChange: (day: string) => void;
}) {
  if (days.length < 2) return null;
  return (
    <Field label="Day">
      {(control) => (
        <Select value={day} onValueChange={onChange}>
          <SelectTrigger {...control}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {days.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

/** A day that runs late: what is marked in the list moves, and says to when. */
function Later({ save: send, ...of }: Saving & Pick<TimesOf, "matches">) {
  const { matches, save } = useAsSent(of.matches, send);
  const it = useLater(matches);
  return (
    <>
      <DayField days={it.days} day={it.day} onChange={it.chooseDay} />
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
        {...of}
        label={it.label ?? "Choose by how much"}
        disabled={!it.label}
        onSave={() => save(it.moves)}
      />
    </>
  );
}

/** All that is left planned again, as matches are planned when they are made. */
function PlanAgain({
  cup,
  save: send,
  onError,
  ...of
}: Saving & Pick<TimesOf, "matches" | "cup">) {
  const { matches, save } = useAsSent(of.matches, send);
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
      <Foot {...of} label={`Move ${matchCount(left.length)}`} onSave={plan} />
    </>
  );
}

/** The times as a message for the group. */
function Send({
  tournament: { id, name },
  matches,
}: Pick<TimesOf, "tournament" | "matches">) {
  const { days, day, chooseDay, times } = useTimesToSend(matches);
  const url = `${window.location.origin}/tournaments/${id}?tab=fixtures`;
  return (
    <>
      <DayField days={days} day={day} onChange={chooseDay} />
      <InviteShare
        id="times-message"
        label="For the group"
        rows={10}
        text={timesText(name, times, url)}
        className="border-t-0 pt-0"
      />
    </>
  );
}

const PARTS = [
  { value: "later", label: "Later" },
  { value: "again", label: "Plan again" },
  { value: "send", label: "Send" },
] as const;

/**
 * The times of a tournament's matches to come: its organisers move them, or
 * plan them again; everybody can send them to the group.
 */
export function TimesDialog({
  tournament,
  matches,
  cup,
  organiser,
}: TimesOf & { organiser: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const first = organiser ? "later" : "send";
  const [part, setPart] = useState<(typeof PARTS)[number]["value"]>(first);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const show = (next: typeof part) => {
    setPart(next);
    setError(null);
  };
  const openDialog = (next: boolean) => {
    if (pending) return;
    if (next) show(first);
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
        // Once the page has the new times.
        startTransition(() => setPart("send"));
      } catch {
        setError(NETWORK_ERROR_MESSAGE);
      }
    });
  };
  const saving = { pending, error, onError: setError, save };
  const title = "Send the times";
  const Icon = organiser ? Clock : Share2;

  return (
    <Dialog open={open} onOpenChange={openDialog}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5">
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {organiser ? "Times" : title}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{organiser ? "Times" : title}</DialogTitle>
          <DialogDescription>
            {organiser
              ? "Move the matches of a day that runs late, plan all that are left again, or tell the group."
              : "The matches to come, as a message for your group."}
          </DialogDescription>
        </DialogHeader>
        {organiser && (
          <Segmented
            label="What to do"
            options={PARTS}
            value={part}
            onChange={show}
            className="flex w-full [&>button]:flex-1"
          />
        )}
        {part === "later" ? (
          <Later {...saving} matches={matches} />
        ) : part === "again" ? (
          <PlanAgain {...saving} matches={matches} cup={cup} />
        ) : (
          <Send tournament={tournament} matches={matches} />
        )}
      </DialogContent>
    </Dialog>
  );
}
