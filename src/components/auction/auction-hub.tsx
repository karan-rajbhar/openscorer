"use client";

import { CheckCircle2, Circle, Gavel } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  copyAuctionSquads,
  resetAuctionBidding,
  setUpAuction,
} from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { ListRow } from "~/components/ds/list";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { ownedTeamIds } from "~/lib/auction/engine";
import { formatAmount } from "~/lib/auction/format";
import {
  ruleLines,
  setupSteps,
  summarise,
  type SetupStep,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type { SquadSync } from "~/lib/auction/store";
import type { AuctionData, AuctionDoc, LiveDoc } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { cn } from "~/lib/utils";
import { squadCopyMessages } from "./squad-copy-report";
import { attempt } from "./attempt";
import { wrapLabel } from "./classes";
import { AuctionShareMenu } from "./auction-share-menu";
import { CategoriesSection } from "./categories-section";
import { AuctionStatusLine, Squads, TeamPurses } from "./parts";
import { PoolSection } from "./pool-section";
import { RegistrationsPanel } from "./registrations-panel";
import { RulesDialog } from "./rules-dialog";
import { TeamsSection } from "./teams-section";
import { TradeDialog } from "./trade-dialog";
import { useAuction } from "./use-auction";

/**
 * The tournament's Auction tab. For organisers it is where the auction is
 * set up (rules, teams and owners, the pool, registrations) and finished
 * off (trades, squads to the teams); for everyone else, where it stands
 * and the way to the board. The bidding itself is on its own screens.
 */

function SetUp({
  tournamentId,
  isOrganiser,
  over,
}: {
  tournamentId: string;
  isOrganiser: boolean;
  over: boolean;
}) {
  const [busy, setBusy] = useState(false);
  if (!isOrganiser || over) {
    return (
      <EmptyState
        icon={Gavel}
        title="This tournament has no auction"
        description="Its organisers can set one up while the tournament runs."
      />
    );
  }
  const start = async () => {
    setBusy(true);
    await attempt(() => setUpAuction(tournamentId));
    setBusy(false);
  };
  return (
    <section className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
      <h3 className="text-base font-semibold text-foreground">
        Run a player auction
      </h3>
      <p className="text-sm text-muted-foreground">
        Every team gets the same purse and bids for players from a pool. One
        person runs it from their phone, everyone follows on theirs or on a big
        screen, and the squads go to the teams when it is over. Nothing is
        charged: the amounts only decide who gets whom.
      </p>
      <Button loading={busy} onClick={() => void start()}>
        Set up the auction
      </Button>
    </section>
  );
}

/** Says what a copy of the squads did, and which teams it left alone. */
function reportCopy(sync: SquadSync): void {
  const say = squadCopyMessages(sync);
  if (say.done) toast.success(say.done);
  if (say.skipped) toast.message(say.skipped);
  if (say.missing) toast.error(say.missing);
}

/** What the organiser does once players have teams. */
function AfterBidding({
  tournamentId,
  auction,
  live,
  summary,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  live: LiveDoc | null;
  summary: AuctionSummary;
}) {
  const [ask, confirmDialog] = useConfirm();
  const [trading, setTrading] = useState(false);
  const [busy, setBusy] = useState<"copy" | "reset" | null>(null);
  const blocked = !!live?.lot;

  const copy = async () => {
    const ok = await ask({
      title: "Copy the squads to the teams?",
      description:
        "Every player the auction placed joins their team's own squad, ready for the fixtures. A player a trade moved leaves the team they were in. Nobody else in a squad is touched, and you can run this again after a change.",
      confirmLabel: "Copy squads",
    });
    if (!ok) return;
    setBusy("copy");
    const sync = await attempt(() => copyAuctionSquads(tournamentId));
    if (sync) reportCopy(sync);
    setBusy(null);
  };

  const reset = async () => {
    const ok = await ask({
      title: "Start the bidding over?",
      description:
        "Everything bid, sold and passed is removed. The rules, teams, pool and players placed before the start stay. Squads already copied to the teams are not changed.",
      confirmLabel: "Start over",
      destructive: true,
    });
    if (!ok) return;
    setBusy("reset");
    const done = await attempt(() => resetAuctionBidding(tournamentId));
    if (done) toast.success("The auction is back to its setup");
    setBusy(null);
  };

  return (
    <section aria-labelledby="auction-after" className="space-y-3">
      <h3
        id="auction-after"
        className="text-base font-semibold text-foreground"
      >
        After the bidding
      </h3>
      <div className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
        <p className="text-sm text-muted-foreground">
          {auction.squads_synced_at
            ? "The squads have been copied to the teams. Copy again after a trade or a late change."
            : "When the squads are settled, copy them to the teams so fixtures and scoring use them."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={auction.status === "finished" ? "primary" : "outline"}
            disabled={summary.sold === 0 || blocked || busy !== null}
            loading={busy === "copy"}
            onClick={() => void copy()}
          >
            Copy squads to the teams
          </Button>
          <Button
            variant="outline"
            disabled={summary.sold === 0 || blocked || busy !== null}
            onClick={() => setTrading(true)}
          >
            Record a trade
          </Button>
        </div>
        {blocked && (
          <p className="text-xs text-muted-foreground">
            Finish with the player on the block first.
          </p>
        )}
      </div>
      <Disclosure title="Start over">
        <div className="space-y-3 px-4 pb-4">
          <p className="text-sm text-muted-foreground">
            Removes the bidding and goes back to the setup, for a practice round
            or a false start.
          </p>
          <Button
            variant="destructive"
            size="sm"
            loading={busy === "reset"}
            disabled={busy !== null}
            onClick={() => void reset()}
          >
            Start the bidding over
          </Button>
        </div>
      </Disclosure>
      {trading && (
        <TradeDialog
          tournamentId={tournamentId}
          summary={summary}
          rules={auction.rules}
          onOpenChange={setTrading}
        />
      )}
      {confirmDialog}
    </section>
  );
}

/**
 * For whoever runs one of the teams without organising the tournament:
 * they copy their own team's auction squad. The server decides who may;
 * someone who runs none of the teams is told so.
 */
function OwnSquadCopy({ tournamentId }: { tournamentId: string }) {
  const { user, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  if (loading || !user) return null;
  const copy = async () => {
    setBusy(true);
    const sync = await attempt(() => copyAuctionSquads(tournamentId));
    if (sync) reportCopy(sync);
    setBusy(false);
  };
  return (
    <section className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
      <p className="text-sm text-muted-foreground">
        Run one of these teams? Copy its auction squad to the team, ready for
        the fixtures. Nobody already in the squad is touched.
      </p>
      <Button variant="outline" loading={busy} onClick={() => void copy()}>
        Copy my team&apos;s squad
      </Button>
    </section>
  );
}

/** Where each step of getting ready is done, on this tab. */
const STEP_ANCHOR: Record<SetupStep["key"], string> = {
  rules: "auction-rules",
  teams: "auction-teams",
  players: "auction-pool",
  owners: "auction-teams",
};

/**
 * Before the start, what is ready and what is not, each step a row that
 * leads to its section: an organiser running a first auction sees the
 * way through setup at a glance.
 */
function ReadyList({ steps }: { steps: SetupStep[] }) {
  return (
    <ul
      aria-label="Getting the auction ready"
      className="divide-y divide-border overflow-hidden rounded-xl border border-border"
    >
      {steps.map((step) => (
        <li key={step.key}>
          <ListRow
            href={`#${STEP_ANCHOR[step.key]}`}
            label={`${step.label}: ${step.done ? "ready" : "to do"}`}
            leading={
              step.done ? (
                <CheckCircle2
                  className="h-5 w-5 text-success"
                  aria-hidden="true"
                />
              ) : (
                <Circle
                  className="h-5 w-5 text-muted-foreground"
                  aria-hidden="true"
                />
              )
            }
            title={step.label}
            subtitle={step.detail}
          />
        </li>
      ))}
    </ul>
  );
}

export function AuctionHub({
  tournamentId,
  tournamentName,
  clubId,
  isOrganiser,
  over,
  initial,
}: {
  tournamentId: string;
  tournamentName: string;
  clubId: string | null;
  isOrganiser: boolean;
  /** The tournament is completed or cancelled. */
  over: boolean;
  initial: AuctionData;
}) {
  const data = useAuction(tournamentId, initial);
  const { auction, pool, results, live } = data;
  const [editingRules, setEditingRules] = useState(false);
  const { user } = useAuth();
  // The teams this person bids for: their way in is their own button.
  const mine = useMemo(
    () => (auction ? ownedTeamIds(auction, user?.id) : []),
    [auction, user?.id],
  );
  const summary = useMemo(
    () => (auction ? summarise(auction, pool, results, live) : null),
    [auction, pool, results, live],
  );

  if (!auction || !summary) {
    return (
      <SetUp
        tournamentId={tournamentId}
        isOrganiser={isOrganiser}
        over={over}
      />
    );
  }

  const { rules } = auction;
  const started = auction.status !== "setup";
  const board = `/tournaments/${tournamentId}/auction`;
  // Any time but with a player on the block (their bids were taken under
  // the rules as they stand) or once it is over.
  const rulesOpen = auction.status !== "finished" && !live?.lot;
  const myTeams = auction.teams.filter((team) => mine.includes(team.id));
  const steps = setupSteps(auction, pool);
  const bids = myTeams.length > 0 && rules.owner_bidding;
  const finished = auction.status === "finished";
  const teamWords = myTeams.length === 1 ? myTeams[0]!.name : "your teams";
  const boardLabel =
    bids && !finished
      ? `Bid for ${teamWords}`
      : auction.status === "live"
        ? "Watch the auction"
        : "See the board";

  return (
    <div className="space-y-6">
      <section className={cn(cardSurface, "space-y-3 p-4 sm:p-5")}>
        <AuctionStatusLine
          status={live?.status ?? auction.status}
          summary={summary}
        />
        {myTeams.length > 0 && !finished && (
          // An owner learns here where and how they bid.
          <p className="text-sm text-foreground">
            {bids
              ? started
                ? `You bid for ${teamWords} from the auction's page, on this phone.`
                : `You bid for ${teamWords}. Open the auction's page when it starts: your Bid button is there.`
              : `You run ${teamWords}. The auctioneer takes the bids in this auction: call yours out in the room.`}
          </p>
        )}
        {isOrganiser && !started && <ReadyList steps={steps.items} />}
        <div className="flex flex-wrap items-center gap-2">
          {isOrganiser && !started && steps.next && (
            // The first step still missing leads; the screen waits for it.
            <Button asChild>
              <a href={`#${STEP_ANCHOR[steps.next.key]}`}>{steps.next.label}</a>
            </Button>
          )}
          {isOrganiser && auction.status !== "finished" && (
            <Button
              variant={!started && steps.next ? "outline" : "primary"}
              asChild
            >
              <Link href={`${board}/run`}>
                {started ? "Run the auction" : "Open the auction screen"}
              </Link>
            </Button>
          )}
          <Button
            variant={isOrganiser ? "outline" : "primary"}
            className={wrapLabel.md}
            asChild
          >
            <Link href={board}>{boardLabel}</Link>
          </Button>
          <AuctionShareMenu
            tournamentId={tournamentId}
            tournamentName={tournamentName}
            data={{ auction, pool, results, live }}
          />
        </div>
      </section>

      <section aria-labelledby="auction-rules" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3
            id="auction-rules"
            className="text-base font-semibold text-foreground"
          >
            Rules
          </h3>
          {isOrganiser && (
            <Button
              variant="outline"
              size="sm"
              disabled={!rulesOpen}
              onClick={() => setEditingRules(true)}
            >
              Edit rules
            </Button>
          )}
        </div>
        <ul
          className={cn(cardSurface, "space-y-1.5 p-4 text-sm text-foreground")}
        >
          {ruleLines(rules).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {isOrganiser && !rulesOpen && (
          <p className="text-xs text-muted-foreground">
            {auction.status === "finished"
              ? "Reopen the auction to change its rules."
              : "Sell or pass the player on the block, then change the rules."}
          </p>
        )}
      </section>

      {isOrganiser ? (
        <>
          <CategoriesSection
            tournamentId={tournamentId}
            auction={auction}
            pool={pool}
            summary={summary}
          />
          <TeamsSection
            tournament={{ id: tournamentId, name: tournamentName }}
            auction={auction}
            summary={summary}
            onEditRules={() => setEditingRules(true)}
          />
          <PoolSection
            tournamentId={tournamentId}
            clubId={clubId}
            auction={auction}
            pool={pool}
            summary={summary}
          />
          <RegistrationsPanel
            tournamentId={tournamentId}
            tournamentName={tournamentName}
            open={auction.registration_open}
            canChange={auction.status !== "finished"}
          />
          {started && (
            <AfterBidding
              tournamentId={tournamentId}
              auction={auction}
              live={live}
              summary={summary}
            />
          )}
        </>
      ) : (
        <>
          <section aria-labelledby="auction-teams" className="space-y-2">
            <h3
              id="auction-teams"
              className="text-base font-semibold text-foreground"
            >
              Teams
            </h3>
            <TeamPurses summary={summary} rules={rules} mine={mine} />
          </section>
          {summary.sold > 0 && <Squads summary={summary} rules={rules} />}
          {started && summary.sold > 0 && !live?.lot && (
            <OwnSquadCopy tournamentId={tournamentId} />
          )}
        </>
      )}

      {editingRules && (
        <RulesDialog
          tournamentId={tournamentId}
          rules={rules}
          open
          onOpenChange={setEditingRules}
        />
      )}
    </div>
  );
}
