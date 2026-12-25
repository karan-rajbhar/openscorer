"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  firstFixtureDay,
  localDateTimeToIso,
  weekdayOf,
} from "~/lib/local-datetime";
import { ChoiceGroup } from "~/components/ds/field";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import {
  SlidersHorizontal,
  Calculator,
  Check,
  X,
  Loader2,
} from "lucide-react";
import { PointsOverrideDialog } from "./points-override-dialog";
import { QualificationCalculator } from "./qualification-calculator";
import {
  generateTournamentFixtures,
  updateRegistrationStatus,
} from "~/app/tournaments/actions";
import { markFinal } from "~/app/tournaments/bracket-actions";
import { toast } from "sonner";

interface PointsOverrideButtonProps {
  tournamentId: string;
  teamId: string;
  teamName: string;
  currentAdjustment?: number | null;
  currentReason?: string | null;
  currentStatus?: string | null;
}

export function PointsOverrideButton(props: PointsOverrideButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7 text-muted-foreground hover:text-foreground"
        title="Manual points / qualification override"
        aria-label="Manual points and qualification override"
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
      </Button>
      <PointsOverrideDialog open={open} onOpenChange={setOpen} {...props} />
    </>
  );
}

interface QualificationCalculatorButtonProps {
  tournamentName: string;
  teams: Array<{
    teamId: string;
    teamName: string;
    matchesPlayed: number;
    points: number;
    netRunRate: number;
    qualificationStatus?: string | null;
    remainingMatches: number;
  }>;
}

export function QualificationCalculatorButton({
  tournamentName,
  teams,
}: QualificationCalculatorButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        <Calculator className="h-3.5 w-3.5 text-link" />
        Qualification calculator
      </Button>
      <QualificationCalculator
        open={open}
        onOpenChange={setOpen}
        tournamentName={tournamentName}
        teams={teams}
      />
    </>
  );
}

/**
 * Round-robin fixtures for every confirmed team: one round a day, or a week
 * (the first match's weekday), from the first match's day and time (in the
 * organiser's own time zone), each match reschedulable afterwards.
 */
export function GenerateFixturesButton({
  tournamentId,
  startDate,
  twice,
  some,
}: {
  tournamentId: string;
  /** The tournament's start date ("2026-11-01"), the first day offered. */
  startDate?: string | null;
  /** Everyone meets everyone twice. */
  twice: boolean;
  /** There are matches already: only those that are missing are made. */
  some: boolean;
}) {
  const router = useRouter();
  const ids = { day: useId(), time: useId(), error: useId() };
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("10:00");
  const [every, setEvery] = useState<"day" | "week">("day");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const openDialog = (next: boolean) => {
    if (loading) return;
    if (next) {
      setDay(firstFixtureDay(startDate, "10:00"));
      setTime("10:00");
      setError(null);
    }
    setOpen(next);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const firstMatchAt = localDateTimeToIso(day, time);
    if (!firstMatchAt) {
      setError("Pick the first match's day and time");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await generateTournamentFixtures(
        tournamentId,
        firstMatchAt,
        every,
      );
      if (res.error) {
        setError(res.error);
        return;
      }
      toast.success(`Generated ${res.count} matches`);
      setOpen(false);
      router.refresh();
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={openDialog}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant={some ? "outline" : "default"}
          className="gap-1.5"
        >
          Generate fixtures
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleGenerate} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle className="text-balance">
              Generate fixtures
            </DialogTitle>
            <DialogDescription>
              Every confirmed team plays every other team{" "}
              {twice ? "twice, home and away swapped" : "once"}, a round at a
              time from the first match.{" "}
              {some && "Matches that are there already stay as they are. "}
              You can reschedule any match afterwards.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor={ids.day}>First match day</Label>
              <Input
                id={ids.day}
                type="date"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="mt-1.5"
                required
              />
            </div>
            <div>
              <Label htmlFor={ids.time}>Start time</Label>
              <Input
                id={ids.time}
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1.5"
                required
              />
            </div>
          </div>
          <ChoiceGroup
            legend="A new round"
            name="fixture-rounds"
            value={every}
            onChange={setEvery}
            options={[
              { value: "day", label: "Every day" },
              {
                value: "week",
                label: weekdayOf(day)
                  ? `Every week, on ${weekdayOf(day)}s`
                  : "Every week",
              },
            ]}
          />
          {error && (
            <p id={ids.error} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => openDialog(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Generate
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A league's final that was made with Schedule match counts in the points
 * table until its organiser says what it is: in one tap, and back again.
 */
export function MarkFinalButton({
  tournamentId,
  matchId,
  teams,
  marked,
}: {
  tournamentId: string;
  matchId: string;
  /** "Lions vs Tigers". */
  teams: string;
  /** It is out of the table. */
  marked: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const save = () =>
    startTransition(async () => {
      try {
        const { error } = await markFinal(tournamentId, matchId, !marked);
        if (error) {
          toast.error(error);
          return;
        }
        toast.success(
          marked
            ? "The match counts in the table again"
            : "The table leaves the final out",
        );
        router.refresh();
      } catch {
        toast.error(NETWORK_ERROR_MESSAGE);
      }
    });
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={save}
      className="h-auto whitespace-normal py-2 wrap-anywhere"
    >
      {pending
        ? "Saving…"
        : marked
          ? `${teams} is not the final: count it in the table`
          : `${teams} is the final: leave it out of the table`}
    </Button>
  );
}

export function RegistrationApprovalActions({
  registrationId,
  tournamentId,
}: {
  registrationId: string;
  tournamentId: string;
}) {
  const [loading, setLoading] = useState(false);

  const handleAction = async (status: "confirmed" | "rejected") => {
    setLoading(true);
    try {
      const res = await updateRegistrationStatus(
        registrationId,
        tournamentId,
        status,
      );
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(
          status === "confirmed"
            ? "Team registration approved"
            : "Registration rejected",
        );
      }
    } catch (err) {
      console.error("Registration action failed:", err);
      toast.error("Action failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <Button
        size="sm"
        variant="outline"
        disabled={loading}
        onClick={() => handleAction("confirmed")}
        className="border-success/40 text-success hover:bg-success/10"
      >
        <Check className="mr-1 h-3.5 w-3.5" />
        Approve
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={loading}
        onClick={() => handleAction("rejected")}
        className="border-destructive/40 text-destructive hover:bg-destructive/10"
      >
        <X className="mr-1 h-3.5 w-3.5" />
        Reject
      </Button>
    </div>
  );
}
