import type * as React from "react";
import Link from "next/link";
import { Loader2, Share2 } from "lucide-react";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Chip } from "~/components/ds/chip";
import { ListCard, ListRow } from "~/components/ds/list";
import { LocalDate } from "~/components/ds/local-date";
import { PlayerLink } from "~/components/ds/player-link";
import type { ClaimToAnswer, MyClaim, NamedPlayer } from "~/lib/claims/types";
import {
  answeredLine,
  becomesYours,
  claimLine,
  isItThem,
  playerLine,
  saidNoLine,
} from "~/lib/claims/words";
import { cn } from "~/lib/utils";
import type { Answered } from "./under-way";

/**
 * "This is me" as it looks; what it does is in the components beside this
 * one, so `/design` can show each state.
 */

/** Side by side while they fit, one under the other in large text. */
const buttons = "flex flex-wrap gap-2 *:grow sm:*:grow-0";

export function Fault({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-sm text-destructive wrap-anywhere">
      {children}
    </p>
  );
}

/** Something is being fetched or made. */
export function Busy({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 text-sm text-muted-foreground"
    >
      <Spinner />
      {children}
    </p>
  );
}

/** A question or a fact, with what can be done about it beside it. */
export function QuietCard({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  /** Its buttons. */
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        cardSurface,
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4",
      )}
    >
      <div className="min-w-0 wrap-anywhere">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

/** Which player it is about: who, for which teams, and when last. */
export function WhoItIs({ player }: { player: NamedPlayer }) {
  const teams = player.teams.map((t) => t.name);
  if (player.moreTeams > 0) teams.push(`${player.moreTeams} more`);
  return (
    <div className="flex items-center gap-4">
      <Avatar name={player.name} src={player.photo} size="lg" />
      <div className="min-w-0 wrap-anywhere">
        <p className="text-lg font-semibold leading-tight text-foreground">
          {player.name}
        </p>
        {teams.length > 0 && (
          <p className="mt-0.5 text-sm text-muted-foreground">
            {teams.join(" · ")}
          </p>
        )}
        {player.lastPlayed && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Last played <LocalDate value={player.lastPlayed} format="short" />
          </p>
        )}
      </div>
    </div>
  );
}

/** What becomes theirs, and the button that says so. */
export function ThatsMe({
  player,
  error,
  children,
}: {
  player: NamedPlayer;
  error?: string | null;
  /** The button. */
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-foreground">
        {becomesYours(player)} This cannot be undone.
      </p>
      {error && <Fault>{error}</Fault>}
      {children}
    </div>
  );
}

/** How it stands after "That's me", and what they can do meanwhile. */
export function HowItStands({
  claim,
  busy = false,
  error = null,
  ownPage,
  onRemind,
  onTakeBack,
  onGoOn,
}: {
  claim: MyClaim;
  /** It is being taken back. */
  busy?: boolean;
  error?: string | null;
  /** Where all of it is once it is theirs; left out on that page. */
  ownPage?: string;
  onRemind: () => void;
  onTakeBack: () => void;
  /** Goes on with matches that stopped half way; left out while they move. */
  onGoOn?: () => void;
}) {
  const { state } = claim;
  return (
    <div className="space-y-3">
      <p
        role="status"
        className="flex items-start gap-2 text-sm text-foreground"
      >
        {state === "moving" && !onGoOn && <Spinner />}
        <span className="min-w-0 wrap-anywhere">{claimLine(claim)}</span>
      </p>
      {error && <Fault>{error}</Fault>}
      {/* Until the first of it has moved. */}
      {(state === "asked" || state === "waits") && (
        <div className={buttons}>
          {state === "asked" && (
            <Button variant="soft" onClick={onRemind}>
              <Share2 aria-hidden="true" />
              Remind them
            </Button>
          )}
          <Button variant="ghost" loading={busy} onClick={onTakeBack}>
            Take it back
          </Button>
        </div>
      )}
      {onGoOn && (
        <Button variant="outline" onClick={onGoOn}>
          Try again
        </Button>
      )}
      {state === "done" && ownPage && (
        <Button asChild variant="soft">
          <Link href={ownPage}>See your page</Link>
        </Button>
      )}
    </div>
  );
}

const Spinner = () => (
  <Loader2
    className="mt-0.5 h-4 w-4 shrink-0 animate-spin"
    aria-hidden="true"
  />
);

/** One they said they are, as a card on Home, their own page and the player's. */
export function ClaimCard({
  claim,
  children,
}: {
  claim: MyClaim;
  /** `HowItStands`. */
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={youSaid(claim)}
      className={cn(cardSurface, "space-y-2 p-4")}
    >
      <h2 className="text-base font-semibold text-foreground wrap-anywhere">
        {youSaid(claim)}
      </h2>
      {children}
    </section>
  );
}

export const youSaid = ({ player }: Pick<MyClaim, "player">) =>
  `You said you are ${player.name}`;

/** Players without an account, to tap the one that is oneself. */
export function WhichIsIt({
  label,
  players,
  asked,
  onPick,
}: {
  label: string;
  players: readonly NamedPlayer[];
  /** Those they said it of, and nobody has answered yet. */
  asked: ReadonlySet<string>;
  onPick: (player: NamedPlayer) => void;
}) {
  return (
    <ListCard columns aria-label={label}>
      {players.map((p) => (
        <ListRow
          key={p.id}
          leading={<Avatar name={p.name} src={p.photo} size="sm" />}
          // Names wrap here: one has to be sure which it is.
          title={
            <span className="block whitespace-normal wrap-anywhere">
              {p.name}
            </span>
          }
          subtitle={
            <span className="block whitespace-normal wrap-anywhere">
              {playerLine(p)}
            </span>
          }
          trailing={asked.has(p.id) ? <Chip>Asked</Chip> : undefined}
          onClick={() => onPick(p)}
        />
      ))}
    </ListCard>
  );
}

/** One question to whoever runs the team, and what came of the answer. */
export function AnswerRow({
  claim,
  answered,
  busy = false,
  error = null,
  as: Heading,
  onYes,
  onNo,
  onGoOn,
}: {
  claim: ClaimToAnswer;
  /** Once they said yes or no. */
  answered?: Answered;
  busy?: boolean;
  error?: string | null;
  as: "h3" | "h4";
  onYes: () => void;
  onNo: () => void;
  /** Goes on with matches that stopped half way. */
  onGoOn: () => void;
}) {
  const { who, player } = claim;
  const their = who.matches
    ? `${who.matches} ${who.matches === 1 ? "match" : "matches"} of their own`
    : "no matches yet";
  const saidNo = !answered && saidNoLine(claim);
  return (
    <li className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <Avatar name={who.name} src={who.photo} />
        <div className="min-w-0 flex-1 wrap-anywhere">
          <Heading className="text-base font-semibold text-foreground">
            {isItThem(who.name, player)}
          </Heading>
          {saidNo && <p className="mt-0.5 text-sm text-foreground">{saidNo}</p>}
          <p className="mt-0.5 text-sm text-muted-foreground">
            {/* As they stand in the teams this person answers for. */}
            {player.name}:{" "}
            {playerLine({ ...player, teams: claim.teams, moreTeams: 0 })}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <PlayerLink
              name={who.name}
              href={`/players/${who.id}`}
              className="text-link"
            />
            {who.username && ` (@${who.username})`}: {their}
          </p>
        </div>
      </div>
      {answered ? (
        <AfterAnswer
          claim={claim}
          answered={answered}
          error={error}
          onGoOn={onGoOn}
        />
      ) : (
        <>
          {error && <Fault>{error}</Fault>}
          <div className={buttons}>
            <Button variant="soft" loading={busy} onClick={onYes}>
              Yes, it is
            </Button>
            <Button variant="outline" disabled={busy} onClick={onNo}>
              No, someone else
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

function AfterAnswer({
  claim,
  answered: { yes, state, moved },
  error,
  onGoOn,
}: {
  claim: ClaimToAnswer;
  answered: Answered;
  error: string | null;
  onGoOn: () => void;
}) {
  const moving = state === "moving";
  return (
    <>
      <p role="status" className="flex items-start gap-2 text-sm text-foreground">
        {moving && !error && <Spinner />}
        <span className="min-w-0 wrap-anywhere">
          {yes && state === "refused"
            ? "This is no longer open."
            : answeredLine(claim, state)}
          {moving && ` ${moved} of ${claim.player.matches} so far.`}
        </span>
      </p>
      {error && <Fault>{error}</Fault>}
      {moving && error && (
        <Button variant="outline" onClick={onGoOn}>
          Try again
        </Button>
      )}
    </>
  );
}
