import { ListOrdered, Plus } from "lucide-react-native";
import { useState } from "react";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { T } from "@/ui/text";
import { MAX_CATEGORIES, type RulesChange } from "~/lib/auction/rules";
import { categoryOf } from "~/lib/auction/summary";
import { ToTournament } from "../entry";
import type { LiveAuction } from "../use-live-auction";
import { categoryPath, categorySays, WHAT_FOR } from "./categories-words";
import { CategorySheet } from "./category-sheet";
import { useChanges } from "./changes";
import { NotNow } from "./not-now";
import { RuleSheet } from "./rule-sheet";
import { RULE_TITLE, ruleSays, whyNotNow } from "./rules-words";

/** Every category with what it is, each on a page of its own, and the order they come up in. */
export function Categories({ now }: { now: LiveAuction }) {
  const { auction: { rules }, pool, busy, saveRules } = useChanges(now);
  const [sheet, setSheet] = useState<{ of: "new" | "order" } | null>(null);
  const { categories } = rules;
  const why = whyNotNow(now, "categories");
  // By then the other may be open, or this one once more: each opening is an object of its own.
  const save = (change: RulesChange) => void saveRules(change, { done: () => setSheet((s) => (s === sheet ? null : s)) });
  const of = { now, rules, busy: busy !== null, onSave: save, onClose: () => setSheet(null) };
  return (
    <>
      <Screen>
        <T c="muted">{WHAT_FOR}</T>
        <NotNow id={now.id} why={why} />
        {categories.length > 0 ? (
          <List>
            {categories.map((c) => (
              <Row
                key={c.id} testID={`category-${c.name}`} title={c.name} note={categorySays(c, rules, pool?.players.filter((p) => p.category_id === c.id).length ?? 0)} noteLines={0}
                // One just made has the name it goes by from the server.
                onPress={categoryOf(now.auction.rules, c.id) ? () => go(categoryPath(now.id, c.id)) : undefined}
              />
            ))}
          </List>
        ) : null}
        {categories.length < MAX_CATEGORIES
          ? <Button testID="add-category" wide look={categories.length ? "soft" : "primary"} icon={Plus} label="Add a category" disabled={why !== null} onPress={() => setSheet({ of: "new" })} />
          : <T v="small" c="muted">{`There can be up to ${MAX_CATEGORIES}.`}</T>}
        {categories.length > 0 ? <List><Row testID="rule-order" icon={ListOrdered} title={RULE_TITLE.order} note={ruleSays("order", rules)} noteLines={0} onPress={why ? undefined : () => setSheet({ of: "order" })} /></List> : null}
        <ToTournament now={now} />
      </Screen>
      <CategorySheet {...of} category={null} open={sheet?.of === "new"} />
      <RuleSheet {...of} rule="order" open={sheet?.of === "order"} />
    </>
  );
}
