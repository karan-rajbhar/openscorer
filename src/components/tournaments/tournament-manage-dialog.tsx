"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Settings2,
  Trash2,
  Loader2,
  AlertTriangle,
  Calendar,
} from "lucide-react";
import {
  updateTournament,
  deleteTournament,
} from "~/app/tournaments/actions";
import { toast } from "sonner";
import { formatStatus } from "~/lib/cricket";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import {
  FORMAT_PRESETS,
  formatForOvers,
  TEST_DAYS_DEFAULT,
} from "~/app/matches/create/match-setup";
import { FORMAT_NOTES, tournamentStage } from "~/app/tournaments/rules";

const STATUSES = [
  { value: "upcoming", label: "Upcoming" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
] as const;

/** Overs to show for a tournament: its own, else its format's. */
function oversOf(t: TournamentManageData): number {
  return (
    t.overs_per_innings ??
    FORMAT_PRESETS.find((p) => p.format === t.match_format)?.overs ??
    20
  );
}

export interface TournamentManageData {
  id: string;
  name: string;
  description?: string | null;
  tournament_format?: string | null;
  match_format?: string | null;
  overs_per_innings?: number | null;
  match_days?: number | null;
  wickets_per_innings?: number | null;
  last_man_stands?: boolean | null;
  status?: string | null;
  venue?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  season_id?: string | null;
}

interface TournamentManageDialogProps {
  tournament: TournamentManageData;
  seasons?: Array<{ id: string; name: string }>;
  clubId?: string | null;
  trigger?: React.ReactNode;
  onSuccess?: () => void;
  onDeleted?: () => void;
  /** Where to go after deleting (the tournament's own page is gone). */
  afterDeleteHref?: string;
}

export function TournamentManageDialog({
  tournament,
  seasons = [],
  trigger,
  onSuccess,
  onDeleted,
  afterDeleteHref,
}: TournamentManageDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("details");

  // Form states
  const [name, setName] = useState(tournament.name);
  const [description, setDescription] = useState(tournament.description ?? "");
  const [tournamentFormat, setTournamentFormat] = useState(
    tournament.tournament_format ?? "league",
  );
  const [matchFormat, setMatchFormat] = useState(
    tournament.match_format ?? "T20",
  );
  const [overs, setOvers] = useState(String(oversOf(tournament)));
  const [matchDays, setMatchDays] = useState(
    String(tournament.match_days ?? TEST_DAYS_DEFAULT),
  );
  const [wickets, setWickets] = useState(
    String(tournament.wickets_per_innings ?? 10),
  );
  const [lastManStands, setLastManStands] = useState(
    Boolean(tournament.last_man_stands),
  );
  // Only what they choose: saving something else must not close it.
  const [status, setStatus] = useState("");
  const [venue, setVenue] = useState(tournament.venue ?? "");
  const [startDate, setStartDate] = useState(tournament.start_date ?? "");
  const [endDate, setEndDate] = useState(tournament.end_date ?? "");
  const [seasonId, setSeasonId] = useState(
    tournament.season_id ?? "none",
  );

  const [confirmDeleteText, setConfirmDeleteText] = useState("");
  const [isUpdating, startUpdateTransition] = useTransition();
  const [isDeleting, startDeleteTransition] = useTransition();

  const handleOpen = (newOpen: boolean) => {
    if (newOpen) {
      setName(tournament.name);
      setDescription(tournament.description ?? "");
      setTournamentFormat(tournament.tournament_format ?? "league");
      setMatchFormat(tournament.match_format ?? "T20");
      setOvers(String(oversOf(tournament)));
      setMatchDays(String(tournament.match_days ?? TEST_DAYS_DEFAULT));
      setWickets(String(tournament.wickets_per_innings ?? 10));
      setLastManStands(Boolean(tournament.last_man_stands));
      setStatus("");
      setVenue(tournament.venue ?? "");
      setStartDate(tournament.start_date ?? "");
      setEndDate(tournament.end_date ?? "");
      setSeasonId(tournament.season_id ?? "none");
      setConfirmDeleteText("");
      setActiveTab("details");
    }
    setOpen(newOpen);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Tournament name is required");
      return;
    }

    const formData = new FormData();
    formData.set("name", name.trim());
    formData.set("description", description.trim());
    formData.set("tournament_format", tournamentFormat);
    formData.set("match_format", matchFormat);
    // A Test has days, not overs.
    if (matchFormat === "Test") formData.set("match_days", matchDays);
    else formData.set("overs_per_innings", overs);
    formData.set("wickets_per_innings", wickets);
    formData.set("last_man_stands", String(lastManStands));
    if (status) formData.set("status", status);
    formData.set("venue", venue.trim());
    if (startDate) formData.set("start_date", startDate);
    if (endDate) formData.set("end_date", endDate);
    if (seasonId && seasonId !== "none") {
      formData.set("season_id", seasonId);
    } else {
      formData.set("season_id", "none");
    }

    startUpdateTransition(async () => {
      let res: Awaited<ReturnType<typeof updateTournament>>;
      try {
        res = await updateTournament(tournament.id, formData);
      } catch {
        toast.error(NETWORK_ERROR_MESSAGE);
        return;
      }
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success("Tournament settings saved");
        setOpen(false);
        router.refresh();
        onSuccess?.();
      }
    });
  };

  const handleDelete = () => {
    if (confirmDeleteText !== tournament.name) {
      toast.error("Tournament name does not match confirmation");
      return;
    }

    startDeleteTransition(async () => {
      let res: Awaited<ReturnType<typeof deleteTournament>>;
      try {
        res = await deleteTournament(tournament.id);
      } catch {
        toast.error(NETWORK_ERROR_MESSAGE);
        return;
      }
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success("Tournament deleted");
        setOpen(false);
        if (afterDeleteHref) router.push(afterDeleteHref);
        else router.refresh();
        onDeleted?.();
      }
    });
  };

  // Until then it says how it stands by its days, as the lists do.
  const stage =
    status ||
    tournamentStage({
      status: tournament.status,
      start_date: startDate,
      end_date: endDate,
    });

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        {trigger ? (
          trigger
        ) : (
          <Button
            variant="outline"
            size="sm"
            aria-label="Manage tournament settings"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Manage
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Manage {tournament.name}
          </DialogTitle>
          <DialogDescription className="sr-only">
            The tournament&apos;s settings, and deleting it.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-2">
          <TabsList className="grid w-full grid-cols-2 h-10">
            <TabsTrigger value="details" className="gap-1.5 text-xs min-h-[36px]">
              Settings
            </TabsTrigger>
            <TabsTrigger
              value="danger"
              className="gap-1.5 text-xs min-h-[36px] text-destructive data-[state=active]:text-destructive"
            >
              Delete
            </TabsTrigger>
          </TabsList>

          <TabsContent value="details" className="mt-4">
            <form
              data-testid="tournament-manage-form"
              onSubmit={handleSave}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="tourn-name" className="text-xs font-semibold">
                  Tournament name
                </Label>
                <Input
                  id="tourn-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Premier League 2026"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tourn-desc" className="text-xs font-semibold">
                  Description
                </Label>
                <Textarea
                  id="tourn-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Rules, sponsor details, or overview..."
                  rows={2}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tourn-format" className="text-xs font-semibold">
                    Tournament format
                  </Label>
                  <Select
                    value={tournamentFormat}
                    onValueChange={setTournamentFormat}
                  >
                    <SelectTrigger
                      id="tourn-format"
                      aria-describedby="tourn-format-note"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="league">League (round robin)</SelectItem>
                      <SelectItem value="knockout">Knockout</SelectItem>
                      <SelectItem value="mixed">Mixed / groups</SelectItem>
                      <SelectItem value="round_robin">Double round robin</SelectItem>
                    </SelectContent>
                  </Select>
                  <p
                    id="tourn-format-note"
                    className="text-xs text-muted-foreground"
                  >
                    {FORMAT_NOTES[tournamentFormat as keyof typeof FORMAT_NOTES]}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="match-format" className="text-xs font-semibold">
                    Match format
                  </Label>
                  <Select
                    value={matchFormat}
                    onValueChange={(v) => {
                      setMatchFormat(v);
                      const preset = FORMAT_PRESETS.find((p) => p.format === v);
                      if (preset?.overs) setOvers(String(preset.overs));
                    }}
                  >
                    <SelectTrigger id="match-format">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FORMAT_PRESETS.map((p) => (
                        <SelectItem key={p.format} value={p.format}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {matchFormat === "Test" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="tourn-days" className="text-xs font-semibold">
                      Days per match
                    </Label>
                    <Select value={matchDays} onValueChange={setMatchDays}>
                      <SelectTrigger id="tourn-days">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 2, 3, 4, 5].map((d) => (
                          <SelectItem key={d} value={String(d)}>
                            {d} {d === 1 ? "day" : "days"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="tourn-overs" className="text-xs font-semibold">
                    Overs per innings
                  </Label>
                  <Input
                    id="tourn-overs"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="50"
                    value={overs}
                    onChange={(e) => {
                      setOvers(e.target.value);
                      const n = Number(e.target.value);
                      if (Number.isInteger(n) && n > 0) {
                        setMatchFormat(formatForOvers(n));
                      }
                    }}
                    className="tabular-nums"
                  />
                </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="tourn-wickets" className="text-xs font-semibold">
                    Wickets per innings
                  </Label>
                  <Input
                    id="tourn-wickets"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="15"
                    value={wickets}
                    onChange={(e) => setWickets(e.target.value)}
                    className="tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tourn-status" className="text-xs font-semibold">
                    Status
                  </Label>
                  <Select value={stage} onValueChange={setStatus}>
                    <SelectTrigger id="tourn-status">
                      {/* "Ended" is no choice: its days are past. */}
                      <SelectValue>{formatStatus(stage)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {STATUSES.map((st) => (
                        <SelectItem key={st.value} value={st.value}>
                          {st.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <label className="col-span-2 flex min-h-9 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={lastManStands}
                    onChange={(e) => setLastManStands(e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-primary"
                  />
                  The last batter bats on alone
                </label>

                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="tourn-venue" className="text-xs font-semibold">
                    Venue / ground
                  </Label>
                  <Input
                    id="tourn-venue"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="e.g. National Cricket Stadium"
                  />
                </div>
              </div>

              {seasons.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="tourn-season" className="text-xs font-semibold">
                    Linked season
                  </Label>
                  <Select value={seasonId} onValueChange={setSeasonId}>
                    <SelectTrigger id="tourn-season">
                      <SelectValue placeholder="Select club season" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None (all seasons)</SelectItem>
                      {seasons.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="tourn-start" className="text-xs font-semibold">
                    Start date
                  </Label>
                  <div className="relative">
                    <Calendar className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      id="tourn-start"
                      type="date"
                      className="pl-8"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tourn-end" className="text-xs font-semibold">
                    End date
                  </Label>
                  <div className="relative">
                    <Calendar className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      id="tourn-end"
                      type="date"
                      className="pl-8"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <DialogFooter className="pt-2 gap-2 sm:gap-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOpen(false)}
                  disabled={isUpdating}
                  className="h-10 min-h-[40px] sm:h-9 text-sm font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isUpdating}
                  className="h-10 min-h-[40px] sm:h-9 text-sm font-semibold"
                >
                  {isUpdating ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    "Save changes"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </TabsContent>

          <TabsContent value="danger" className="mt-4 space-y-4">
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                <AlertTriangle className="h-4 w-4" />
                Permanent tournament deletion
              </h4>
              <p className="mt-1 text-xs text-muted-foreground">
                Deleting this tournament removes its points table, its team registrations and the fixtures that have not started. Matches that started or finished stay, with their scorecards, as matches outside any tournament. This cannot be undone.
              </p>
              <div className="mt-4 space-y-2">
                <Label htmlFor="confirm-del" className="text-xs font-medium text-foreground">
                  Type <span className="font-semibold text-destructive">{tournament.name}</span> to confirm:
                </Label>
                <Input
                  id="confirm-del"
                  value={confirmDeleteText}
                  onChange={(e) => setConfirmDeleteText(e.target.value)}
                  placeholder={tournament.name}
                  className="h-10 sm:h-9 text-base sm:text-xs"
                />
              </div>
              <div className="mt-4 flex justify-end">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={confirmDeleteText !== tournament.name || isDeleting}
                  onClick={handleDelete}
                >
                  {isDeleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Permanently Delete Tournament
                </Button>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
