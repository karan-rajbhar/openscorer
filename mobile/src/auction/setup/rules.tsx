import { useRef, useState } from "react";
import { go } from "@/ui/go";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { T } from "@/ui/text";
import type { AuctionRules } from "~/lib/auction/types";
import { ToTournament } from "../entry";
import { partPath } from "../links";
import type { LiveAuction } from "../use-live-auction";
import { useChanges } from "./changes";
import { NotNow } from "./not-now";
import { PartRows } from "./part-rows";
import { RuleSheet } from "./rule-sheet";
import { ownersMissing, RULE_TITLE, ruleSays, whyNotNow, type Rule } from "./rules-words";

/** Every rule with what it is now. A tap changes that one alone. */
export function Rules({ now }: { now: LiveAuction }) {
  const { auction, busy, saveRules } = useChanges(now);
  const { rules, turn } = useSwitches(auction.rules, (change) => saveRules(change, { waits: true }));
  const [sheet, setSheet] = useState<{ open: boolean; rule: Rule }>({ open: false, rule: "purse" });
  /** The owners' seconds, for who turns their bids off by mistake: these go with them. */
  const clock = useRef<Pick<AuctionRules, "timer_seconds" | "auto_close"> | null>(null);
  const why = whyNotNow(now, "rules");
  const missing = ownersMissing(auction.teams);

  const row = (rule: Rule) => <Row testID={`rule-${rule}`} title={RULE_TITLE[rule]} note={ruleSays(rule, rules)} noteLines={0} onPress={why ? undefined : () => setSheet({ open: true, rule })} />;
  const turnOwners = () => {
    if (rules.owner_bidding) clock.current = { timer_seconds: rules.timer_seconds, auto_close: rules.auto_close };
    turn({ owner_bidding: !rules.owner_bidding, ...(rules.owner_bidding ? null : clock.current) });
  };
  return (
    <>
      <Screen>
        <NotNow id={now.id} why={why} />
        <SectionTitle title="Money" />
        <List>
          {row("purse")}
          {row("base_price")}
          {row("unit")}
        </List>
        <SectionTitle title="Squads" />
        <List>{row("squads")}</List>
        <SectionTitle title="Bids" />
        <List>
          {row("increments")}
          {row("order")}
        </List>
        <SectionTitle title="Players nobody bid for" />
        <List>
          <Turn
            testID="rule-reoffer_unsold" title="They can come up again" note="Once all the others have come up"
            on={rules.reoffer_unsold} fixed={why !== null} onToggle={() => turn({ reoffer_unsold: !rules.reoffer_unsold })}
          />
          {rules.reoffer_unsold ? row("reoffer_percent") : null}
        </List>
        <SectionTitle title="Bids from phones" />
        <List>
          <Turn
            testID="rule-owner_bidding" title="Owners bid from their phones" note="Each owner signs in and bids for their own team. You can still enter the bids called out in the hall."
            on={rules.owner_bidding} fixed={why !== null} onToggle={turnOwners}
          />
          {rules.owner_bidding && missing ? <Row testID="name-owners" title="Name the owners" note={missing} onPress={() => go(partPath(now.id, "owners"))} /> : null}
          {rules.owner_bidding ? row("timer_seconds") : null}
          {rules.owner_bidding && rules.timer_seconds !== null ? (
            <Turn
              testID="rule-auto_close" title="Sell by itself when the time is up" note="To the team with the bid, or unsold without one. Leave it off if bids are called out too: then you decide."
              on={rules.auto_close} fixed={why !== null} onToggle={() => turn({ auto_close: !rules.auto_close })}
            />
          ) : null}
        </List>
        <PartRows now={{ ...now, auction }} parts={["categories"]} />
        <ToTournament now={now} />
      </Screen>
      <RuleSheet
        now={now} rules={rules} {...sheet} busy={busy !== null} onClose={() => setSheet({ ...sheet, open: false })}
        onSave={(change) => {
          const { rule } = sheet;
          // By then another may be open.
          void saveRules(change, { done: () => setSheet((s) => (s.rule === rule ? { ...s, open: false } : s)) });
        }}
      />
    </>
  );
}

/** On or off; `fixed`, it can only be read. */
const Turn = ({ on, fixed, onToggle, ...row }: { testID: string; title: string; note: string; on: boolean; fixed: boolean; onToggle: () => void }) =>
  fixed ? <Row {...row} noteLines={0} end={<T v="strong" c="muted">{on ? "On" : "Off"}</T>} /> : <SwitchRow {...row} noteLines={0} on={on} onToggle={onToggle} />;

/** Switches turn at once, and back where the server says no. */
function useSwitches(saved: AuctionRules, save: (change: Partial<AuctionRules>) => Promise<void> | undefined) {
  const [turned, setTurned] = useState<Partial<AuctionRules>>({});
  const waiting = useRef(0);
  const turn = (change: Partial<AuctionRules>) => {
    setTurned((t) => ({ ...t, ...change }));
    waiting.current += 1;
    void save(change)?.then(() => {
      waiting.current -= 1;
      if (waiting.current === 0) setTurned({});
    });
  };
  return { rules: { ...saved, ...turned }, turn };
}
