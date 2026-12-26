import { Fragment } from "react";
import { List, SectionTitle, SwitchRow } from "@/ui/list";
import { T } from "@/ui/text";
import { AUTO_RULE_GROUPS } from "~/components/overlay/auto-graphics";
import { byThemselves, changeRule, REPLAYS_NEED, ruleWords, switchThem, THEY_COME } from "~/lib/overlay/choices";
import { autoRulesIn, isReplayRule } from "~/lib/overlay-state";
import type { Desk } from "./use-desk";

export const ALONE = "Graphics by themselves";

/** What the stream shows without anybody pressing a key: all of it, or one by one. How long each stays is set in the site's control room. */
export function ByItself({ desk: { now, choose } }: { desk: Desk }) {
  const which = byThemselves(now);
  const rules = autoRulesIn(now);
  return (
    <>
      <List>
        <SwitchRow testID="graphics-alone" title="Show them" note={THEY_COME[which]} noteLines={0} on={which !== "none"} onToggle={() => choose(switchThem(now, which === "none"), ALONE)} />
      </List>
      {AUTO_RULE_GROUPS.map(({ title: group, ids }) => (
        <Fragment key={group}>
          <SectionTitle title={group} />
          {ids.every(isReplayRule) ? <T v="small" c="muted">{`${REPLAYS_NEED} How that is done stands behind More.`}</T> : null}
          <List>
            {ids.map((id) => {
              const { title, note } = ruleWords(id);
              const { on } = rules[id]!;
              return <SwitchRow key={id} testID={`rule-${id}`} title={title} note={note} noteLines={0} on={on} onToggle={() => choose(changeRule(now, id, { on: !on }), ALONE)} />;
            })}
          </List>
        </Fragment>
      ))}
    </>
  );
}
