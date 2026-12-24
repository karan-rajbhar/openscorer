import { useEffect, useRef, useState } from "react";
import { useAim } from "~/components/auction/use-aim";
import { useAutoClose } from "~/components/auction/use-auction";
import { AIM_MS, AIM_NEW_PLAYER_MS } from "~/lib/auction/aim";
import { nextBidOf, standingOf } from "~/lib/auction/rules";
import type { LiveDoc } from "~/lib/auction/types";
import { barOf, feltOf, inPlaceOf, standsOf, stillChosen, tapSaid, type Bar, type BidKey, type Chosen, type Sent } from "./bid-words";
import { doneSaid } from "./board-words";
import type { LiveAuction } from "./use-live-auction";

/** How long a refusal stands in the small line's place: then what is left counts more again. */
const READ_MS = 6_000;

export interface Bids {
  bar: Bar;
  /** In the small line's place: what became of the last tap. */
  said: { text: string; brief: boolean } | null;
  /** What was set beside the key; null: the next step. */
  chosen: number | null;
  choose: (amount: number | null) => void;
  /** The most any of their teams can bid. */
  most: number;
  onPressIn: () => void;
  press: (key: BidKey) => void;
  /** Who is up is on their list. */
  wanted: boolean;
  /** Another one once there is something they have to see at once: somebody new, or a bid gone past theirs. */
  look: string | null;
}

interface With {
  /** Whom they want. */
  list: ReadonlySet<string>;
  /** The clock has run out. */
  up: boolean;
  play: (feel: "sent" | "refused" | "outbid" | "won" | "wanted") => void;
}

/**
 * An owner's bids. Once for the page: the bar and the foot of the sheet over
 * it are two views of the same keys, and each thing is felt once. Null for who
 * owns no team, and while there is nothing to bid for. No phone code: tested
 * in `src/lib/app-auction`.
 */
export function useBids(now: LiveAuction, { list, up, play }: With): Bids | null {
  const { live, mine, line, busy, send } = now;
  const { rules, teams } = now.auction;
  const lot = live?.lot ?? null;
  const owns = mine.length > 0;

  const [picked, setPicked] = useState<Chosen | null>(null);
  /** What the key became by their own tap on an amount. */
  const [led, setLed] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [read, setRead] = useState<Sent | null>(null);
  /** The server has it, and no news of it is here yet. */
  const [taken, setTaken] = useState<Sent | null>(null);

  const chosen = stillChosen(picked, lot, rules);
  // Passed, it is gone: an Undo does not bring it back.
  if (picked && chosen === null) setPicked(null);
  // It has counted, or its player is gone: nothing more is said of it, whatever an Undo or a new start brings back.
  if (sent && (lot?.seq !== sent.seq || inPlaceOf(sent, lot)?.team_id === sent.team_id)) setSent(null);
  const next = lot && nextBidOf(rules, lot);
  const value = chosen ?? next;
  // Any news ends it, whatever it is. Not told by the number of bids: an Undo gives the old one back.
  if (taken && live?.rev !== taken.rev) setTaken(null);
  const sending = busy === "bid" ? sent : taken;
  const bar = live && owns && (live.status === "live" || live.status === "paused") ? barOf({ rules, teams, mine, live, line, up, chosen, sending, done: lot ? null : doneSaid(now) }) : null;

  // One for all the keys, as they change together. It outlives every player.
  const what = lot && bar?.keys.some((key) => key.bid !== null) ? `${lot.seq}:${value}` : "";
  const aim = useAim(what, {
    rest: lot?.bids === 0 ? AIM_NEW_PLAYER_MS : AIM_MS,
    own: what === led || now.own === "bid" || now.own === "undo",
  });

  const heard = useRef<LiveDoc | null>(null);
  /** The bid of which they have not felt yet what became of it. */
  const open = useRef<Sent | null>(null);
  useEffect(() => {
    const before = heard.current;
    heard.current = live;
    if (!before || !live || before === live || !owns) return;
    const feel = feltOf(before, live, mine, list, open.current);
    if (inPlaceOf(open.current, live.lot)) open.current = null;
    if (feel) play(feel);
  });

  const press = (key: BidKey) => {
    // Asked once for each tap, as it takes the touch with it.
    const may = aim.mayGo();
    if (!live || !lot || key.bid === null) {
      // There was something to bid when the finger came down.
      if (may === "moved") play("refused");
      return;
    }
    if (may !== "go") return play("refused");
    const bid: Sent = { seq: lot.seq, team_id: key.team_id, amount: key.bid, bids: lot.bids, rev: live.rev };
    setSent(bid);
    open.current = bid;
    void send({ type: "bid", team_id: bid.team_id, amount: bid.amount }).then((ok) => {
      // The news has told them, or another bid has gone out since.
      if (open.current !== bid) return;
      open.current = null;
      const at = heard.current;
      if (ok) {
        if (at?.rev !== bid.rev) return;
        // Bid again it would only be refused.
        setTaken(bid);
        play("sent");
      } else if (!at?.lot || at.lot.seq === bid.seq) play("refused");
    });
  };

  // Where a player sells by himself and the auctioneer's phone did not do it. Not all owners' phones at once.
  const [late] = useState(() => 2_500 + Math.round(Math.random() * 1_500));
  useAutoClose(now.auction, live, up ? 0 : null, send, owns && rules.owner_bidding, late);

  const tap = tapSaid({ rules, teams, lot, sending: sending !== null, sent, notice: now.notice, missed: aim.missed && what ? value : null });
  const brief = tap?.brief === true;
  useEffect(() => {
    if (!brief) return;
    const timer = setTimeout(() => setRead(sent), READ_MS);
    return () => clearTimeout(timer);
  }, [brief, sent]);

  if (!bar) return null;
  return {
    bar, chosen, press,
    said: brief && read === sent ? null : tap,
    choose: (amount) => {
      setPicked(lot && amount !== null ? { seq: lot.seq, amount } : null);
      setLed(lot && `${lot.seq}:${amount ?? next}`);
    },
    most: Math.max(...(live?.teams ?? []).filter((team) => mine.includes(team.id)).map((team) => standingOf(rules, team).max_bid)),
    onPressIn: aim.onPressIn,
    wanted: lot !== null && list.has(lot.player_id),
    // Not by the bar's colour: that goes and comes with the line.
    look: lot && `${lot.seq} ${standsOf(lot, { rules, teams, mine }).tone === "warn"}`,
  };
}
