import { ArrowDown, ArrowUp, Check, Plus, X } from "lucide-react-native";
import { useRef, useState, type ComponentProps, type ComponentType, type Ref } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Tiles } from "@/scoring/ball-sheets";
import { Stepper } from "@/scoring/stepper";
import { Button, IconButton } from "@/ui/button";
import { Field, type FieldRef } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T, useTextScale } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { amountHint, typedAmount, unitSuffix } from "~/lib/auction/format";
import { levelsFrom, nextLevel, type TypedLevel } from "~/lib/auction/levels";
import { MAX_SLABS, MAX_SQUAD, type RulesChange } from "~/lib/auction/rules";
import type { AmountUnit, AuctionRules } from "~/lib/auction/types";
import { partPath } from "../links";
import type { LiveAuction } from "../use-live-auction";
import { amountOf, amountOnKey } from "../words";
import { affordSaid, againSaid, amountSaid, changeOf, check, draftOf, inTurn, ladderSaid, moved, ORDERS, RULE_ABOUT, RULE_TITLE, whyNotNow, type Draft, type Rule } from "./rules-words";

interface RuleSheetOf {
  now: LiveAuction;
  /** As they are shown, with what this phone just changed. */
  rules: AuctionRules;
  open: boolean;
  rule: Rule;
  /** Something is on its way to the server. */
  busy: boolean;
  onSave: (change: RulesChange) => void;
  onClose: () => void;
}

/** One rule, and one key that saves it. */
export function RuleSheet({ now, rules, open, rule, busy, onSave, onClose }: RuleSheetOf) {
  const [was, setWas] = useState(open);
  const [draft, setDraft] = useState(() => draftOf(rules));
  const [tried, setTried] = useState(false);
  // What is typed stays as typed, whatever comes in meanwhile. Opened again, it begins anew.
  if (was !== open) {
    setWas(open);
    if (open) {
      setDraft(draftOf(rules));
      setTried(false);
    }
  }
  const fields = useRef<Partial<Record<string, FieldRef | null>>>({});
  const why = whyNotNow(now, "rules");
  const { next, wrong } = check(rules, rule, draft);
  // Half typed, an amount is not wrong yet. The squads are not typed.
  const said = tried || rule === "squads" ? wrong : null;
  const here = said?.field?.startsWith(rule) ? said : null;
  const save = () => {
    if (busy || why) return;
    setTried(true);
    if (wrong) return fields.current[wrong.field ?? ""]?.focus();
    const change = changeOf(rule, draft);
    if (JSON.stringify(change) === JSON.stringify(changeOf(rule, draftOf(rules)))) onClose();
    else onSave(change);
  };
  const Body = BODY[rule];
  return (
    <Sheet
      open={open} onClose={onClose} title={RULE_TITLE[rule]} note={RULE_ABOUT[rule]}
      footer={
        <>
          {why ? <T v="small" c="muted" accessibilityLiveRegion="polite">{why}</T> : said && !here ? <T v="small" c="danger" accessibilityLiveRegion="polite">{said.message}</T> : null}
          <Button testID="save-rule" wide label={busy ? "Saving" : "Save"} busy={busy} disabled={why !== null} onPress={save} />
        </>
      }
    >
      <Body
        id={now.id} rules={rules} next={next} draft={draft} set={(part) => setDraft((d) => ({ ...d, ...part }))} onDone={save} onClose={onClose}
        at={(field) => ({ error: here?.field === field ? here.message : null, ref: (f) => { fields.current[field] = f; } })}
      />
    </Sheet>
  );
}

interface BodyOf {
  id: string;
  rules: AuctionRules;
  /** The rules with what is typed in them; null while something is wrong. */
  next: AuctionRules | null;
  draft: Draft;
  set: (part: Partial<Draft>) => void;
  /** For a field, by its name in the rules: what is wrong with it, and the way to it. */
  at: (field: string) => { error: string | null; ref: Ref<FieldRef> };
  onDone: () => void;
  onClose: () => void;
}

const NUMBER = { keyboardType: "number-pad", selectTextOnFocus: true, maxLength: 14, returnKeyType: "done" } as const;

const amount = (rule: "purse" | "base_price", label: string) =>
  function Amount({ rules, next, draft, set, at, onDone }: BodyOf) {
    return (
      <>
        <Field
          testID={rule} autoFocus {...NUMBER} {...at(rule)} label={`${label} (${unitSuffix(rules)})`} value={draft[rule]} hint={amountSaid(draft[rule], rules)}
          onChangeText={(text) => set({ [rule]: text })} onSubmitEditing={onDone}
        />
        {next ? <T v="small" c="muted">{affordSaid(next)}</T> : null}
      </>
    );
  };

/** One of a few, with what it means. */
function One(row: ComponentProps<typeof Row> & { chosen: boolean }) {
  const colors = useColors();
  return <Row {...row} noteLines={0} end={row.chosen ? <Check size={20} color={colors.onSoft} /> : <View />} />;
}

const UNITS: readonly (readonly [AmountUnit, string])[] = [["points", "Points"], ["money", "Money"]];

function Unit({ rules, draft, set }: BodyOf) {
  return (
    <>
      <List>
        {UNITS.map(([unit, title]) => (
          <One key={unit} testID={`unit-${unit}`} title={title} note={`The purse is ${amountOf(rules.purse, { unit, currency: draft.currency.trim() || "₹" })}`} chosen={draft.unit === unit} onPress={() => set({ unit })} />
        ))}
      </List>
      {draft.unit === "money" ? <Field testID="currency" label="Its sign" value={draft.currency} onChangeText={(currency) => set({ currency })} maxLength={4} selectTextOnFocus autoCorrect={false} returnKeyType="done" /> : null}
    </>
  );
}

function Squads({ next, draft: { min_squad, max_squad }, set }: BodyOf) {
  return (
    <>
      <List>
        <Stepper title="Smallest" one="player" value={min_squad} min={1} max={MAX_SQUAD} onChange={(n) => set({ min_squad: n, max_squad: Math.max(n, max_squad) })} />
        <Stepper title="Largest" one="player" value={max_squad} min={min_squad} max={MAX_SQUAD} onChange={(n) => set({ max_squad: n })} />
      </List>
      {next ? <T v="small" c="muted">{affordSaid(next)}</T> : null}
    </>
  );
}

function Steps({ rules, draft: { levels }, set, at }: BodyOf) {
  // Beside the fields, not beside their names.
  const down = 19 * useTextScale() + 9;
  const change = (to: TypedLevel[]) => set({ levels: to });
  const bigger = levels.length > 1;
  const ladder = ladderSaid(levels, rules);
  const field = (i: number, key: keyof TypedLevel, label: string, fixed = false) => (
    <View style={{ flex: 1 }}>
      <Field
        testID={`${key === "from" ? "from" : "adds"}-${i}`} {...NUMBER} {...at(`increments.${i}.${key}`)} label={label} editable={!fixed} value={levels[i]![key]} hint={amountHint(levels[i]![key], rules)}
        onChangeText={(text) => change(levels.map((l, j) => (j === i ? { ...l, [key]: text } : l)))}
      />
    </View>
  );
  return (
    <>
      <List>
        <One testID="steps-same" title="The same all the way" note="Whatever the price" chosen={!bigger} onPress={() => change(levels.slice(0, 1))} />
        <One testID="steps-bigger" title="Bigger at higher prices" note="As in the IPL: little while the price is low" chosen={bigger} onPress={() => { if (!bigger) change(levelsFrom(typedAmount(levels[0]!.step), rules.base_price)); }} />
      </List>
      {bigger ? levels.map((level, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          {field(i, "from", "From", i === 0)}
          {field(i, "step", "Adds")}
          <View style={{ width: 44, paddingTop: down }}>{i > 0 ? <IconButton icon={X} label={`Remove the step from ${amountOnKey(typedAmount(level.from) ?? 0, rules)}`} onPress={() => change(levels.filter((_, j) => j !== i))} /> : null}</View>
        </View>
      )) : <View style={{ flexDirection: "row" }}>{field(0, "step", `Each bid adds (${unitSuffix(rules)})`)}</View>}
      {bigger && levels.length < MAX_SLABS ? <Button look="soft" size="sm" icon={Plus} label="Add a step" onPress={() => change([...levels, nextLevel(levels, rules.base_price)])} /> : null}
      {ladder ? <T v="small" c="muted" figures accessibilityLabel={`From the base price, bids go ${ladder.replace(/ → /g, ", ")}`}>{`From the base price, bids go ${ladder}`}</T> : null}
    </>
  );
}

function Order({ id, rules: { categories }, draft: { order, turns }, set, onClose }: BodyOf) {
  const row = inTurn(categories, turns);
  const move = (at: number, by: 1 | -1) => {
    set({ turns: moved(row.map((c) => c.id), at, by) });
    AccessibilityInfo.announceForAccessibility(`${row[at]!.name} is number ${at + by + 1} of ${row.length}`);
  };
  return (
    <>
      <List>
        {ORDERS.map(([value, title, note]) => value === "category" && row.length === 0
          ? <Row key={value} testID={`order-${value}`} title={title} note="Make the categories first" onPress={() => { onClose(); go(partPath(id, "categories")); }} />
          : <One key={value} testID={`order-${value}`} title={title} note={note} chosen={order === value} onPress={() => set({ order: value })} />)}
      </List>
      {order === "category" && row.length > 1 ? (
        <>
          <T v="label">In this order</T>
          <List>
            {/* By place and not by category: who moves one with TalkBack stays on the key. */}
            {row.map((c, i) => (
              <Row
                key={i} title={`${i + 1}. ${c.name}`}
                end={
                  <View style={{ flexDirection: "row" }}>
                    <IconButton icon={ArrowUp} label={`Move ${c.name} up`} disabled={i === 0} onPress={() => move(i, -1)} />
                    <IconButton icon={ArrowDown} label={`Move ${c.name} down`} disabled={i === row.length - 1} onPress={() => move(i, 1)} />
                  </View>
                }
              />
            ))}
          </List>
        </>
      ) : null}
    </>
  );
}

interface Usual {
  rule: "reoffer_percent" | "timer_seconds";
  items: readonly { value: string; label: string }[];
  across: number;
  hint: string;
}

/** The usual ones a tap away, and a field for any other. */
function Numbers({ rule, items, across, hint, draft, set, at, onDone }: Usual & BodyOf) {
  // Typed, a number stays in its field, also while it is on its way to 100.
  const [other, setOther] = useState(() => (items.some((i) => i.value === draft[rule]) ? "" : draft[rule]));
  return (
    <>
      <Tiles across={across} items={items} value={other ? null : draft[rule]} onChange={(value) => { setOther(""); set({ [rule]: value }); }} />
      <Field testID={rule} {...NUMBER} {...at(rule)} maxLength={3} label="Another number" hint={hint} value={other} onChangeText={(text) => { setOther(text); set({ [rule]: text }); }} onSubmitEditing={onDone} />
    </>
  );
}

const PERCENTS = ["25", "50", "75", "100"].map((value) => ({ value, label: `${value}%` }));
const SECONDS = ["", "10", "15", "20", "30"].map((value) => ({ value, label: value || "None" }));

const BODY: Record<Rule, ComponentType<BodyOf>> = {
  purse: amount("purse", "Purse"),
  base_price: amount("base_price", "Base price"),
  unit: Unit,
  squads: Squads,
  increments: Steps,
  order: Order,
  reoffer_percent: (of) => (
    <>
      <Numbers {...of} rule="reoffer_percent" items={PERCENTS} across={4} hint="10 to 100 percent" />
      {of.next ? <T v="small" c="muted">{againSaid(of.next)}</T> : null}
    </>
  ),
  timer_seconds: (of) => <Numbers {...of} rule="timer_seconds" items={SECONDS} across={3} hint="5 to 300 seconds" />,
};
