"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  approveAuctionRegistration,
  getAuctionRegistrations,
  rejectAuctionRegistration,
  setAuctionRegistrationOpen,
} from "~/app/tournaments/auction-actions";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { Chip } from "~/components/ds/chip";
import { Disclosure } from "~/components/ds/disclosure";
import { Field, Input, SearchField } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { LocalDate } from "~/components/ds/local-date";
import {
  PlayerSearchNote,
  SameNameNote,
} from "~/components/players/player-search-note";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { InviteShare } from "~/components/invite-share";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { CouldNotLoad } from "~/components/ui/could-not-load";
import { Skeleton } from "~/components/ui/skeleton";
import {
  cameOf,
  NAMELESS,
  nameless,
  typedName,
} from "~/lib/auction/setup-words";
import {
  MAX_LISTED_DECIDED,
  MAX_LISTED_WAITING,
  MAX_REGISTRATION_NAME,
  type AuctionRegistration,
} from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import {
  usePlayerSearch,
  useSameNameCheck,
  type PlayerSearchState,
} from "~/lib/hooks/usePlayerSearch";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import {
  foundPlayerHint,
  typedHandle,
  type FoundPlayer,
} from "~/lib/player-search";
import {
  auctionRegistrationMessage,
  auctionRegistrationPath,
  registrationDetailLine,
} from "./registration-message";
import { asideFigure, wrapLabel } from "./classes";

/**
 * The organiser's side of the auction's registration link: opening and
 * closing it, sharing it, and deciding on the players who put themselves
 * forward. Nobody who registers is a player until a decision here: as a
 * new player, as the player they already are on OpenScorer (searched first,
 * so a regular is not made twice), or not at all.
 */

/** What an organiser decides about one registration. */
type Decision =
  /** `name`: typed here, where none was sent in. */
  | { kind: "new"; name?: string }
  | { kind: "existing"; player: FoundPlayer }
  | { kind: "reject" };

type Decide = (
  registration: AuctionRegistration,
  decision: Decision,
) => Promise<boolean>;

/** The registrations as the panel has them: never an empty list for a failure. */
type Listing =
  | { status: "loading" }
  | { status: "failed"; message: string | null }
  | { status: "ready"; rows: AuctionRegistration[] };

/** The section's heading, as the Auction tab's other sections name theirs. */
const HEADING_ID = "auction-registration";

const noSubscription = () => () => {};

/** This site's origin, known only in the browser ("" until hydrated). */
function useOrigin(): string {
  return useSyncExternalStore(
    noSubscription,
    () => window.location.origin,
    () => "",
  );
}

/** Reads the registrations when the panel mounts, and again when asked. */
function useRegistrations(tournamentId: string, wanted: boolean) {
  const [listing, setListing] = useState<Listing>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    latest.current += 1;
    const call = latest.current;
    let next: Listing;
    try {
      const res = await getAuctionRegistrations(tournamentId);
      next =
        res.error !== null
          ? { status: "failed", message: res.error }
          : { status: "ready", rows: res.data };
    } catch {
      next = { status: "failed", message: null };
    }
    // Two reads in flight: the later one's answer is the one shown.
    if (call === latest.current) setListing(next);
    return next.status === "ready" ? next.rows : undefined;
  }, [tournamentId]);

  // Not for every visit to the tab: only where there can be something to
  // decide (the link is open) or the organiser asks to see them.
  useEffect(() => {
    if (!wanted) return;
    void load();
  }, [load, wanted]);

  const retry = () => {
    setListing({ status: "loading" });
    void load();
  };
  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };
  return { listing, reload: load, retry, refresh, refreshing };
}

/** Sends a decision; answers what to say, or the refusal as it came. */
async function sendDecision(
  tournamentId: string,
  registration: AuctionRegistration,
  decision: Decision,
): Promise<{ error: string } | { error: null; message: string }> {
  if (decision.kind === "reject") {
    const res = await rejectAuctionRegistration(tournamentId, registration.id);
    return res.error !== null
      ? { error: res.error }
      : { error: null, message: `${registration.name}: registration rejected` };
  }
  const res = await approveAuctionRegistration(
    tournamentId,
    registration.id,
    decision.kind === "new"
      ? { create: true, name: decision.name }
      : { player_id: decision.player.id },
  );
  if (res.error !== null) return { error: res.error };
  const name =
    decision.kind === "new"
      ? (decision.name ?? registration.name)
      : decision.player.name;
  return {
    error: null,
    message:
      res.data.added === 0
        ? `${name} was already in the player list`
        : `${name} added to the player list`,
  };
}

/** The message to share, with WhatsApp and Copy, as invites are shared. */
function ShareLink({
  tournamentId,
  tournamentName,
}: {
  tournamentId: string;
  tournamentName: string;
}) {
  const origin = useOrigin();
  if (!origin) return null;
  const link = `${origin}${auctionRegistrationPath(tournamentId)}`;
  return (
    <InviteShare
      id={`auction-registration-${tournamentId}`}
      label="Message to share"
      hint="The link opens the form without signing in."
      text={auctionRegistrationMessage(tournamentName, link)}
      link={link}
      className="px-4 pb-4 sm:px-5 sm:pb-5"
    />
  );
}

/** What the link is for, or why it cannot be opened. */
function aboutRegistration(canChange: boolean, isOpen: boolean): string {
  if (!canChange) {
    return "The auction has finished. Nobody can send in a name or be added now.";
  }
  return isOpen
    ? "Players put their names forward through the link, without signing in. Nobody joins the player list until you add them here."
    : "Open registration to get a link for players who have no account. They put their names forward, and you decide who joins the player list.";
}

/** Whether the link is open, the button that changes it, and the link. */
function RegistrationLink({
  tournamentId,
  tournamentName,
  open,
  canChange,
}: {
  tournamentId: string;
  tournamentName: string;
  open: boolean;
  canChange: boolean;
}) {
  // What this screen last set, until the auction itself says otherwise.
  const [given, setGiven] = useState(open);
  const [shown, setShown] = useState(open);
  if (given !== open) {
    setGiven(open);
    setShown(open);
  }
  const [saving, setSaving] = useState(false);
  const aboutId = useId();
  // A finished auction takes no registrations, whatever the switch says.
  const isOpen = canChange && shown;

  const toggle = async () => {
    const next = !isOpen;
    setSaving(true);
    try {
      const res = await setAuctionRegistrationOpen(tournamentId, next);
      if (res.error !== null) toast.error(res.error);
      else {
        setShown(next);
        toast.success(next ? "Registration is open" : "Registration is closed");
      }
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <h3 id={HEADING_ID} className="text-base font-semibold text-foreground">
          Player registration
        </h3>
        <Chip tone={isOpen ? "success" : "neutral"}>
          {isOpen ? "Open" : "Closed"}
        </Chip>
      </div>
      <Card>
        <div className="space-y-3 p-4 sm:p-5">
          <p id={aboutId} className="text-pretty text-sm text-muted-foreground">
            {aboutRegistration(canChange, isOpen)}
          </p>
          <Button
            type="button"
            variant={isOpen ? "outline" : "soft"}
            className="w-full sm:w-auto"
            disabled={!canChange}
            loading={saving}
            aria-describedby={aboutId}
            onClick={() => void toggle()}
          >
            {isOpen ? "Close registration" : "Open registration"}
          </Button>
        </div>
        {isOpen && (
          <ShareLink
            tournamentId={tournamentId}
            tournamentName={tournamentName}
          />
        )}
      </Card>
    </>
  );
}

/** Someone the search found: their name, and who they are in a few words. */
function FoundPlayerButton({
  player,
  disabled,
  busy,
  onPick,
}: {
  player: FoundPlayer;
  disabled: boolean;
  busy: boolean;
  onPick: () => void;
}) {
  return (
    <ListRow
      disabled={disabled}
      onClick={onPick}
      leading={<Avatar name={player.name} size="sm" />}
      title={player.name}
      subtitle={foundPlayerHint(player)}
      trailing={
        busy ? (
          <Loader2
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <UserPlus className="h-4 w-4 text-link" aria-hidden="true" />
        )
      }
    />
  );
}

/**
 * The name is already searched when the dialog opens: focus the dialog, not
 * its search box, so a phone's keyboard does not cover the people found.
 */
function focusDialogItself(event: Event) {
  event.preventDefault();
  (event.currentTarget as HTMLElement | null)?.focus();
}

/**
 * Picks the player a registration already is: the app's own search, the
 * registered name typed in. Looking and failing to look are both said, so
 * neither reads as "nobody has that name".
 */
function ExistingPlayerDialog({
  registration,
  name,
  nameSearch,
  disabled,
  onClose,
  onPick,
}: {
  registration: AuctionRegistration;
  /** What they are called, and the search already made for it. */
  name: string;
  nameSearch: PlayerSearchState;
  disabled: boolean;
  onClose: () => void;
  /** Resolves true once the registration is approved as this player. */
  onPick: (player: FoundPlayer) => Promise<boolean>;
}) {
  const [query, setQuery] = useState(name);
  const [picked, setPicked] = useState<string | null>(null);
  const trimmed = query.trim();
  const searchable = (typedHandle(trimmed) ?? trimmed).length >= 2;
  // The registered name was searched when the row opened: not again.
  const asRegistered = trimmed === name;
  const typed = usePlayerSearch(searchable && !asRegistered ? trimmed : "");
  const search = asRegistered ? nameSearch : typed;
  const off = disabled || picked !== null;

  const pick = async (player: FoundPlayer) => {
    setPicked(player.id);
    const done = await onPick(player);
    setPicked(null);
    if (done) onClose();
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="sm:max-w-[440px]"
        onOpenAutoFocus={focusDialogItself}
      >
        <DialogHeader>
          <DialogTitle className="text-balance wrap-break-word">
            Which player is {registration.name}?
          </DialogTitle>
          <DialogDescription>
            Pick the player they already are on OpenScorer, so their matches and
            figures stay together. Type a name or @username to look for someone
            else.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <SearchField
            aria-label="Search players"
            placeholder="Name or @username"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {searchable && (
            <div className="space-y-2">
              {search.players.length > 0 && (
                <ListCard
                  role="group"
                  aria-label="Players on OpenScorer"
                  className="sm:max-h-[300px] sm:overflow-y-auto"
                >
                  {search.players.map((player) => (
                    <FoundPlayerButton
                      key={player.id}
                      player={player}
                      disabled={off}
                      busy={picked === player.id}
                      onPick={() => void pick(player)}
                    />
                  ))}
                </ListCard>
              )}
              <PlayerSearchNote
                search={search}
                query={trimmed}
                listed={search.players.length}
              />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Who the search found of this name, before a new player is added. */
function FoundNote({
  twin,
  found,
}: {
  twin: FoundPlayer | null;
  found: number;
}) {
  if (twin) {
    return (
      <p className="px-1 text-xs text-muted-foreground">
        {twin.name} is already on OpenScorer ({foundPlayerHint(twin)}). If this
        is the same person, choose “This is an existing player”, so their
        matches stay together.
      </p>
    );
  }
  if (found === 0) return null;
  return (
    <p className="px-1 text-xs text-muted-foreground">
      {found === 1
        ? "1 player on OpenScorer has a name like this."
        : `${found} players on OpenScorer have a name like this.`}{" "}
      If this is one of them, choose “This is an existing player”.
    </p>
  );
}

/**
 * The three decisions. They keep their places whatever the search finds, so
 * nothing moves under a thumb: only the likelier one is filled in.
 */
function ReviewActions({
  lead,
  newLabel,
  newOff,
  off,
  acting,
  onExisting,
  onNew,
  onReject,
}: {
  /** The likelier decision, once the search has answered. */
  lead: "existing" | "new" | null;
  newLabel: string;
  /** A new player waits for the search's answer, and for a name. */
  newOff: boolean;
  off: boolean;
  acting: Decision["kind"] | null;
  onExisting: () => void;
  onNew: () => void;
  onReject: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <Button
        type="button"
        variant={lead === "existing" ? "soft" : "outline"}
        disabled={off}
        loading={acting === "existing"}
        onClick={onExisting}
      >
        This is an existing player
      </Button>
      <Button
        type="button"
        variant={lead === "new" ? "soft" : "outline"}
        className={wrapLabel.md}
        disabled={off || newOff}
        loading={acting === "new"}
        onClick={onNew}
      >
        {newLabel}
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="text-destructive hover:bg-destructive/10"
        disabled={off}
        loading={acting === "reject"}
        onClick={onReject}
      >
        Reject
      </Button>
    </div>
  );
}

/**
 * Which decision the search points to: someone found, the existing player;
 * nobody found, a new one. Neither while it is looking or could not look.
 */
function leadOf(search: PlayerSearchState): "existing" | "new" | null {
  if (search.players.length > 0) return "existing";
  return search.status === "done" ? "new" : null;
}

/**
 * The decision on one registration. Opening it looks the name up among
 * existing players (one search, for this row only). With someone of that
 * name already on OpenScorer, "This is an existing player" leads and a new
 * player takes a second tap, in the words the app uses elsewhere.
 */
function Review({
  id,
  registration,
  disabled,
  onDecide,
}: {
  id: string;
  registration: AuctionRegistration;
  /** Another registration is being decided. */
  disabled: boolean;
  onDecide: Decide;
}) {
  const [typed, setTyped] = useState("");
  const unnamed = nameless(registration);
  const name = unnamed ? typedName(typed) : registration.name;
  const search = usePlayerSearch(name);
  // The people found are on the screen: a shared first name counts too.
  const sameName = useSameNameCheck(name, search.players, search.players);
  const [picking, setPicking] = useState(false);
  const [acting, setActing] = useState<Decision["kind"] | null>(null);
  const [ask, confirmDialog] = useConfirm();
  const off = disabled || acting !== null;

  const run = async (decision: Decision) => {
    setActing(decision.kind);
    const done = await onDecide(registration, decision);
    setActing(null);
    return done;
  };
  const reject = async () => {
    const sure = await ask({
      title: `Reject ${registration.name}?`,
      description: "They are not told. They can send in their name again.",
      confirmLabel: "Reject",
      destructive: true,
    });
    if (sure) void run({ kind: "reject" });
  };

  return (
    <div
      id={id}
      role="group"
      aria-label={`Decide on ${registration.name}`}
      className="mt-3 space-y-3 rounded-lg bg-muted/50 p-3"
    >
      {unnamed && (
        <Field label="Their name" hint={NAMELESS}>
          {(control) => (
            <Input
              {...control}
              autoComplete="off"
              maxLength={MAX_REGISTRATION_NAME}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
        </Field>
      )}
      <PlayerSearchNote
        search={{ status: search.status, retry: search.retry, more: false }}
        query={name}
        listed={search.players.length}
      />
      {sameName.asking && sameName.twin ? (
        <SameNameNote twin={sameName.twin} similar={!sameName.exact} />
      ) : (
        <FoundNote twin={sameName.twin} found={search.players.length} />
      )}
      <ReviewActions
        lead={leadOf(search)}
        newLabel={
          sameName.asking
            ? `Yes, add a second “${name}”`
            : "Add as a new player"
        }
        newOff={!name || search.status === "searching"}
        off={off}
        acting={acting}
        onExisting={() => setPicking(true)}
        // Never a slip: with someone of that name found, the first tap asks.
        onNew={() => {
          if (!sameName.allow()) return;
          void run({ kind: "new", name: unnamed ? name : undefined });
        }}
        onReject={() => void reject()}
      />
      {confirmDialog}
      {picking && (
        <ExistingPlayerDialog
          registration={registration}
          name={name}
          nameSearch={search}
          disabled={off}
          onClose={() => setPicking(false)}
          onPick={(player) => run({ kind: "existing", player })}
        />
      )}
    </div>
  );
}

/** A registration waiting for a decision: what was sent, then Review. */
function WaitingRow({
  registration,
  canDecide,
  disabled,
  onDecide,
}: {
  registration: AuctionRegistration;
  canDecide: boolean;
  disabled: boolean;
  onDecide: Decide;
}) {
  const [open, setOpen] = useState(false);
  const reviewing = open && canDecide;
  const reviewId = useId();
  const detail = registrationDetailLine(registration);
  return (
    <li className="px-4 py-3 [contain-intrinsic-size:auto_5.5rem] [content-visibility:auto] sm:px-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="wrap-break-word text-sm font-medium text-foreground">
            {registration.name}
          </p>
          {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
          {registration.note && (
            <p className="wrap-break-word text-sm text-foreground">
              Note: {registration.note}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Sent <LocalDate value={registration.created_at} format="cardTime" />
          </p>
        </div>
        {canDecide && (
          <Button
            type="button"
            variant="outline"
            // Every row has this button: its name says whose it is.
            aria-label={`${reviewing ? "Close" : "Review"} ${registration.name}`}
            aria-expanded={reviewing}
            aria-controls={reviewing ? reviewId : undefined}
            onClick={() => setOpen((now) => !now)}
          >
            {reviewing ? "Close" : "Review"}
          </Button>
        )}
      </div>
      {reviewing && (
        <Review
          id={reviewId}
          registration={registration}
          disabled={disabled}
          onDecide={onDecide}
        />
      )}
    </li>
  );
}

/** A count, which is not all of them where as many came as are ever given. */
const countSaid = (n: number, most: number) => (n < most ? `${n}` : `${most}+`);

/** The registrations already decided, with what was decided. */
function DecidedList({ rows }: { rows: AuctionRegistration[] }) {
  return (
    <Disclosure
      title="Already decided"
      aside={
        <span className={asideFigure}>
          {countSaid(rows.length, MAX_LISTED_DECIDED)}
        </span>
      }
    >
      {rows.length >= MAX_LISTED_DECIDED && (
        <p className="px-4 pb-3 text-xs text-muted-foreground sm:px-5">
          These are some of them. All who were added are under Players.
        </p>
      )}
      <ul className="divide-y divide-border border-t border-border">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex items-center gap-3 px-4 py-2.5 [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto] sm:px-5"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {row.name}
              </p>
              <p className="text-xs text-muted-foreground">
                <LocalDate value={row.updated_at} format="cardTime" />
              </p>
            </div>
            {/* A short word: the name keeps the room. */}
            <Chip tone={row.status === "approved" ? "success" : "neutral"}>
              {row.status === "approved" ? "Added" : "Rejected"}
            </Chip>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

/** The registrations that were read: waiting ones, then the decided. */
function RegistrationList({
  rows,
  canDecide,
  busyId,
  refreshing,
  onRefresh,
  onDecide,
}: {
  rows: AuctionRegistration[];
  canDecide: boolean;
  /** The registration being decided, if any. */
  busyId: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  onDecide: Decide;
}) {
  const waiting = rows.filter((row) => row.status === "pending");
  const decided = rows.filter((row) => row.status !== "pending");
  return (
    <>
      <Card>
        <div className="flex items-center justify-between gap-3 py-2 pl-4 pr-2 sm:pl-5">
          <div className="flex min-w-0 items-center gap-2">
            <h4 className="text-sm font-semibold text-foreground">
              Waiting for a decision
            </h4>
            {waiting.length > 0 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                {countSaid(waiting.length, MAX_LISTED_WAITING)}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            loading={refreshing}
            disabled={busyId !== null}
            onClick={onRefresh}
          >
            Refresh
          </Button>
        </div>
        {waiting.length >= MAX_LISTED_WAITING && (
          <p className="px-4 pb-3 text-xs text-muted-foreground sm:px-5">
            {MAX_LISTED_WAITING} are shown at once. Others come as you decide.
          </p>
        )}
        {waiting.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">
            {decided.length > 0
              ? "Nobody is waiting."
              : "Nobody has registered yet."}
          </p>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {waiting.map((row) => (
              <WaitingRow
                key={row.id}
                registration={row}
                canDecide={canDecide}
                disabled={busyId !== null}
                onDecide={onDecide}
              />
            ))}
          </ul>
        )}
      </Card>
      {decided.length > 0 && <DecidedList rows={decided} />}
    </>
  );
}

export function RegistrationsPanel({
  tournamentId,
  tournamentName,
  open,
  canChange,
}: {
  tournamentId: string;
  tournamentName: string;
  /** The auction's `registration_open`. */
  open: boolean;
  /** False once the auction has finished: the link stays closed. */
  canChange: boolean;
}) {
  const uid = useAuth().user?.id ?? "";
  const [asked, setAsked] = useState(false);
  const wanted = open || asked;
  const { listing, reload, retry, refresh, refreshing } = useRegistrations(
    tournamentId,
    wanted,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const decide: Decide = async (registration, decision) => {
    setBusyId(registration.id);
    try {
      const res = await sendDecision(tournamentId, registration, decision);
      if (res.error === null) {
        toast.success(res.message);
        await reload();
        return true;
      }
      // Another organiser may have been first, or a tap of one's own whose
      // answer was lost on the way: the list says which.
      const rows = await reload();
      const row = rows?.find((r) => r.id === registration.id);
      if (!row || row.status === "pending") {
        toast.error(res.error);
        return false;
      }
      const came = cameOf(row, rows, uid);
      (came.good ? toast.success : toast.info)(came.text);
      return came.good;
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
      return false;
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby={HEADING_ID} className="space-y-3">
      <RegistrationLink
        tournamentId={tournamentId}
        tournamentName={tournamentName}
        open={open}
        canChange={canChange}
      />
      {/* Offered only while nothing has been read: a list already on
          show (the link was open, then closed) stays, with its own
          refresh. */}
      {!wanted && listing.status === "loading" && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setAsked(true)}
        >
          Show registrations
        </Button>
      )}
      {wanted && listing.status === "loading" && (
        <Card
          role="status"
          aria-label="Loading registrations"
          className="space-y-3 p-4 sm:p-5"
        >
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      )}
      {listing.status === "failed" && (
        <div role="alert" className="space-y-2">
          <CouldNotLoad what="registrations" onRetry={retry} />
          {/* What the server said, when it said something of its own. */}
          {listing.message && (
            <p className="text-center text-sm text-muted-foreground">
              {listing.message}
            </p>
          )}
        </div>
      )}
      {listing.status === "ready" && (
        <RegistrationList
          rows={listing.rows}
          canDecide={canChange}
          busyId={busyId}
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          onDecide={decide}
        />
      )}
    </section>
  );
}
