"use client";

import { useCallback, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Handshake, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  createNextRound,
  previewNextRound,
  putThrough,
  type NextRoundOptions,
  type NextRoundPreview,
  type UndecidedMatch,
} from "~/app/tournaments/bracket-actions";
import { TeamCrest } from "~/components/ds/avatar";
import { ListCard, ListRow } from "~/components/ds/list";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  localDateTimeToIso,
  todayLocalDateInput,
  toLocalDateTimeInput,
} from "~/lib/local-datetime";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { PLAY_ON, playOnWords } from "~/lib/tournament-scheduler";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

const GROUP_OPTIONS = [2, 3, 4, 5, 6, 7, 8];
const QUALIFIER_OPTIONS = [1, 2, 3, 4];
const AFTER_LEAGUE = [...PLAY_ON].sort((a, b) => a - b);

/**
 * The first match's day and time to offer, in local time: the day after
 * the latest fixture (tomorrow, if that has passed) at the same time, else the start date while it is to
 * come (or tomorrow) at 10:00.
 */
export function suggestedStart(
  latestScheduledAt: string | null | undefined,
  startDate: string | null | undefined,
  now = new Date(),
): FirstMatch {
  const latest = latestScheduledAt ? new Date(latestScheduledAt) : null;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (latest && !Number.isNaN(latest.getTime())) {
    latest.setDate(latest.getDate() + 1);
    const [day = "", time = "10:00"] = toLocalDateTimeInput(
      latest.toISOString(),
    ).split("T");
    // The round before may have ended a while ago.
    return { day: latest > now ? day : todayLocalDateInput(tomorrow), time };
  }
  const start = startDate ? new Date(`${startDate}T10:00`) : null;
  return {
    // A start date that has passed would put the round in the past.
    day: startDate && start && start > now ? startDate : todayLocalDateInput(tomorrow),
    time: "10:00",
  };
}

interface FirstMatch {
  day: string;
  time: string;
}

/** The first match's day and time, in local time. */
function FirstMatchFields({
  value,
  onChange,
}: {
  value: FirstMatch;
  onChange: (next: FirstMatch) => void;
}) {
  const ids = { day: useId(), time: useId() };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor={ids.day}>First match day</Label>
        <Input
          id={ids.day}
          type="date"
          value={value.day}
          onChange={(e) => onChange({ ...value, day: e.target.value })}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={ids.time}>Start time</Label>
        <Input
          id={ids.time}
          type="time"
          value={value.time}
          onChange={(e) => onChange({ ...value, time: e.target.value })}
          required
        />
      </div>
    </div>
  );
}

/**
 * Who goes on from a match that nobody won: one tap saves it. Answered, it
 * stays: until the next match is made it can be changed. Buttons, not radios:
 * those are chosen by the arrow keys too, also by one pressed to scroll.
 */
function WhoGoesOn({
  match,
  sending,
  waits,
  onChoose,
}: {
  match: UndecidedMatch;
  /** The answer on its way, of this match. */
  sending: string | null;
  /** One of another match is on its way. */
  waits: boolean;
  onChoose: (teamIds: string) => void;
}) {
  const chosen = sending ?? match.chosen.join();
  const row = (value: string, words: string, leading: React.ReactNode) => (
    <ListRow
      key={value}
      leading={leading}
      title={<span className="whitespace-normal wrap-anywhere">{words}</span>}
      trailing={
        value === sending ? (
          <Loader2
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : value === chosen ? (
          <Check
            className="h-4 w-4 text-primary-soft-foreground"
            aria-hidden="true"
          />
        ) : null
      }
      selected={value === chosen}
      pressed={value === chosen}
      onClick={() => {
        if (value !== chosen) onChoose(value);
      }}
    />
  );
  return (
    <fieldset disabled={waits} aria-busy={sending !== null || undefined}>
      <legend className="mb-2 text-sm font-medium text-foreground">
        <span className="block text-xs font-normal text-muted-foreground">
          {`${match.label} · ${match.ended}`}
        </span>
        {match.final ? "Who gets the cup?" : "Who goes through?"}
      </legend>
      <ListCard>
        {match.teams.map((t) =>
          row(
            t.id,
            t.name,
            <TeamCrest
              name={t.name}
              shortName={t.short_name}
              logoUrl={t.logo_url}
              size="sm"
            />,
          ),
        )}
        {match.final &&
          row(
            match.teams.map((t) => t.id).join(),
            "They share it",
            <Handshake
              className="mx-1.5 h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />,
          )}
      </ListCard>
      {match.chosen.length === 0 && (
        <Button asChild variant="link" size="sm" className="mt-1 px-0">
          <Link href={`/matches/${match.id}`}>Open the match</Link>
        </Button>
      )}
    </fieldset>
  );
}

/**
 * "Create next round" for a knockout or mixed tournament: shows what would
 * be created (groups, a knockout round with its byes) or why nothing can
 * be yet, and creates it on confirm from the day and time chosen (group
 * rounds a day apart, a knockout round's matches together). Of a match that
 * nobody won it asks who goes on. After a league (`league`) it is the final,
 * or a round before that, between the first of the table.
 */
export function NextRoundDialog({
  tournamentId,
  league = false,
  title = "Create next round",
  startDate,
  latestScheduledAt,
}: {
  tournamentId: string;
  league?: boolean;
  title?: string;
  /** The tournament's start date ("2026-11-01"). */
  startDate?: string | null;
  /** When its latest fixture is scheduled (ISO). */
  latestScheduledAt?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // How many go through is the server's to say until one is chosen.
  const [options, setOptions] = useState<NextRoundOptions>({ groupCount: 2 });
  const [preview, setPreview] = useState<NextRoundPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState<{ id: string; teamIds: string } | null>(null);
  const [start, setStart] = useState<FirstMatch>({ day: "", time: "10:00" });

  const refresh = useCallback(
    async (next: NextRoundOptions) => {
      setLoading(true);
      const res = await previewNextRound(tournamentId, next).catch(() => ({
        data: null,
        error: "Could not work out the next round",
      }));
      if (res.error) toast.error(res.error);
      // Where it cannot be read, what is asked stays. The round of before
      // goes: it may not be the one that would be made now.
      setPreview((p) => res.data ?? (p && { ...p, kind: "undecided" }));
      setLoading(false);
    },
    [tournamentId],
  );

  const show = () => {
    setStart(suggestedStart(latestScheduledAt, startDate));
    // Else it opens with the focus on a side, and Space, pressed to scroll,
    // chooses it.
    setPreview(null);
    setOpen(true);
    void refresh(options);
  };

  const choose = (next: NextRoundOptions) => {
    setOptions(next);
    void refresh(next);
  };

  const answer = async (id: string, teamIds: string) => {
    if (sending) return;
    setSending({ id, teamIds });
    const chosen = teamIds.split(",");
    try {
      const { error } = await putThrough(tournamentId, id, chosen);
      if (error) toast.error(error);
      else {
        // Saved, also where what comes next cannot be read.
        setPreview(
          (p) =>
            p && {
              ...p,
              undecided: p.undecided.map((m) =>
                m.id === id ? { ...m, chosen } : m,
              ),
            },
        );
        router.refresh();
      }
      await refresh(options);
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setSending(null);
    }
  };

  const create = async () => {
    const firstMatchAt = localDateTimeToIso(start.day, start.time);
    if (!firstMatchAt) {
      toast.error("Pick the first match's day and time");
      return;
    }
    setCreating(true);
    try {
      const res = await createNextRound(
        tournamentId,
        { ...options, qualifiersPerGroup: through },
        firstMatchAt,
      );
      if (res.error || !res.data) {
        toast.error(res.error ?? "Could not create the next round");
        return;
      }
      toast.success(
        `${res.data.label}: ${res.data.count} ${res.data.count === 1 ? "match" : "matches"} created`,
      );
      setOpen(false);
      router.refresh();
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setCreating(false);
    }
  };

  const through = options.qualifiersPerGroup ?? preview?.qualifiersPerGroup;
  const canCreate =
    !!preview && (preview.kind === "groups" || preview.kind === "knockout");

  return (
    <>
      <Button size="sm" variant="outline" onClick={show}>
        {title}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {league
                ? "The first of the table play on, the best of them against the last. Create each round once the one before has results."
                : "Matches are created between known teams only, so create each round once the previous one has results. Seeds follow the order teams were confirmed; the best seed left plays the worst."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {preview?.needsGroupCount && (
              <div className="space-y-2">
                <Label htmlFor="next-round-groups">Groups</Label>
                <Select
                  value={String(options.groupCount ?? 2)}
                  onValueChange={(v) =>
                    choose({ ...options, groupCount: Number(v) })
                  }
                >
                  <SelectTrigger id="next-round-groups">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GROUP_OPTIONS.filter(
                      (n) => n * 2 <= Math.max(4, preview.teamCount),
                    ).map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n} groups
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {preview?.needsQualifiers && (
              <div className="space-y-2">
                <Label htmlFor="next-round-qualifiers">
                  {league ? "Who plays on" : "Teams through from each group"}
                </Label>
                <Select
                  value={String(through)}
                  onValueChange={(v) =>
                    choose({ ...options, qualifiersPerGroup: Number(v) })
                  }
                >
                  <SelectTrigger
                    id="next-round-qualifiers"
                    // A whole sentence takes another line on a phone.
                    className="h-auto min-h-10 whitespace-normal text-left [&>span]:line-clamp-none"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-w-(--radix-select-trigger-width)">
                    {(league
                      ? AFTER_LEAGUE.filter((n) => n <= preview.teamCount)
                      : QUALIFIER_OPTIONS
                    ).map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {league ? playOnWords(n) : n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {preview?.undecided.map((m) => (
              <WhoGoesOn
                key={m.id}
                match={m}
                sending={sending?.id === m.id ? sending.teamIds : null}
                waits={sending !== null && sending.id !== m.id}
                onChoose={(teamIds) => void answer(m.id, teamIds)}
              />
            ))}

            <div aria-live="polite" aria-busy={loading}>
              {loading && !preview ? (
                <p className="text-sm text-muted-foreground">Working it out…</p>
              ) : preview?.kind === "undecided" ? null : preview?.message &&
                !canCreate ? (
                <p className="rounded-xl bg-muted p-3 text-sm text-foreground">
                  {preview.message}
                </p>
              ) : preview && canCreate ? (
                <div className="space-y-3">
                  {preview.message && (
                    <p className="text-sm text-muted-foreground">
                      {preview.message}
                    </p>
                  )}
                  <h3 className="text-sm font-semibold text-foreground">
                    {preview.label}
                  </h3>
                  <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-xl bg-muted px-3">
                    {preview.matches.map((m, i) => (
                      <li
                        key={`${m.label}-${i}`}
                        // On a phone the two names have the line to themselves.
                        className="py-2 text-sm sm:flex sm:items-baseline sm:gap-3"
                      >
                        <span className="block text-muted-foreground sm:w-28 sm:shrink-0">
                          {m.label}
                        </span>
                        <span className="min-w-0 text-foreground wrap-anywhere">
                          {m.home} vs {m.away}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {preview.byes.length > 0 && (
                    <p className="text-sm text-muted-foreground">
                      Byes to the next round: {preview.byes.join(", ")}
                    </p>
                  )}
                </div>
              ) : null}
            </div>

            {canCreate && <FirstMatchFields value={start} onChange={setStart} />}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {preview && !canCreate ? "Close" : "Cancel"}
            </Button>
            <Button
              onClick={() => void create()}
              disabled={!canCreate || creating || loading || sending !== null}
            >
              {creating
                ? "Creating…"
                : canCreate
                  ? `Create ${preview!.matches.length} ${preview!.matches.length === 1 ? "match" : "matches"}`
                  : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
