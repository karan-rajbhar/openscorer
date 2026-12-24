import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ScrollView, View } from "react-native";
import { play } from "@/bridge/haptics";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { Press } from "@/ui/press";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAim, type Aimed } from "~/components/auction/use-aim";
import { AIM_MS, AIM_NEW_PLAYER_MS } from "~/lib/auction/aim";
import { amountHint, typedAmount, unitSuffix } from "~/lib/auction/format";
import { nextBidOf } from "~/lib/auction/rules";
import type { AuctionRules, LiveLot } from "~/lib/auction/types";
import { amountOf, amountOnKey, offered, typedWrong } from "./words";

interface AmountsOf {
  rules: AuctionRules;
  /** Null: nobody is up. The row keeps its place. */
  lot: LiveLot | null;
  /** What the key beside it would bid; null: the next step. */
  value: number | null;
  onChange: (amount: number | null) => void;
  /** The most the team can bid: more is not offered. */
  most?: number;
  /** There to see, not to choose from. */
  disabled?: boolean;
  /** The price moved by a tap on this very page: nobody has to get used to it. */
  own?: boolean;
  /** For the team it is about, where one person has two. */
  label?: string;
}

/**
 * What to bid: the next step, three jumps, and "Other". A tap only sets what
 * the key says, it sends nothing.
 */
export function Amounts({ lot, own = false, ...of }: AmountsOf) {
  const least = lot ? nextBidOf(of.rules, lot) : 0;
  // The row moves with every bid. Watched from here, as `Choose` begins anew with each player.
  const aim = useAim(lot ? `${lot.seq}:${least}` : "", { rest: lot?.bids === 0 ? AIM_NEW_PLAYER_MS : AIM_MS, own });
  // As high as with somebody up, or the key below would move under the thumb.
  return <View style={{ height: HIGH }}>{lot && least <= (of.most ?? Infinity) ? <Choose {...of} lot={lot} aim={aim} /> : null}</View>;
}

const HIGH = 46;

function Choose({ rules, lot, value, onChange, most, disabled = false, label = "What to bid", aim }: AmountsOf & { lot: LiveLot; aim: Aimed }) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  // For the player it was opened with: it goes with them.
  const [asked, setAsked] = useState<number | null>(null);
  const { least, amounts, chosen, other } = offered(rules, lot, value, most);
  // The next step stays what it is: it goes on with the price.
  const choose = (amount: number) => onChange(amount === least ? null : amount);
  // Too soon after the row moved, the finger was meant for what stood there before. One that was down by then has what it saw.
  const pick = (amount: number) => (aim.mayGo() === "soon" ? play("refused") : choose(amount));
  // The next step is the first, and it is lit again after each bid.
  useEffect(() => {
    if (value === null) list.current?.scrollTo({ x: 0, animated: false });
  }, [value]);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: 6 }}>
      {/* With large text or in lakhs they do not all fit on a small phone. "Other" always does. */}
      <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, gap: 6 }}>
        {amounts.map((amount) => (
          <Amount
            key={amount} grows testID={`amount-${amount}`} text={amountOnKey(amount, rules)} spoken={amountOf(amount, rules)}
            on={amount === chosen} disabled={disabled} onPressIn={aim.onPressIn} onPress={() => pick(amount)}
          />
        ))}
      </ScrollView>
      <Amount
        testID="amount-other" text={other === null ? "Other" : amountOnKey(other, rules)} spoken={other === null ? "Another amount" : `${amountOf(other, rules)}. Another amount`}
        on={other !== null} disabled={disabled} onPress={() => setAsked(lot.seq)}
      />
      {/* It stays while the keys are off, with what was typed: it sends nothing. */}
      <OtherSheet open={asked === lot.seq} onClose={() => setAsked(null)} name={lot.name} rules={rules} least={least} most={most} onChoose={choose} />
    </View>
  );
}

interface AmountOf {
  text: string;
  spoken: string;
  on: boolean;
  disabled: boolean;
  /** Shares the room that is left. "Other" does not: it would take half of it from the amounts. */
  grows?: boolean;
  onPressIn?: () => void;
  onPress: () => void;
  testID: string;
}

function Amount({ text, spoken, on, disabled, grows = false, onPressIn, onPress, testID }: AmountOf) {
  const colors = useColors();
  return (
    <Press
      testID={testID} ink={on ? colors.onSoft : colors.foreground} disabled={disabled} onPressIn={onPressIn} onPress={onPress} hitSlop={{ top: 2, bottom: 2 }}
      accessibilityRole="radio" accessibilityState={{ checked: on, disabled }} accessibilityLabel={spoken}
      style={{ flexGrow: grows ? 1 : 0, minWidth: 54, height: HIGH, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: radius.md, borderWidth: on ? 2 : 1, borderColor: on ? colors.onSoft : colors.input, backgroundColor: on ? colors.soft : colors.card }}
    >
      <T v="label" figures c={on ? "onSoft" : "foreground"} numberOfLines={1}>{text}</T>
    </Press>
  );
}

/** One field that says back what was typed: a nought too many shows at once. */
function OtherSheet({ open, onClose, name, rules, least, most, onChoose }: {
  open: boolean; onClose: () => void; name: string; rules: AuctionRules; least: number; most?: number; onChoose: (amount: number) => void;
}) {
  const [typed, setTyped] = useState({ open, text: "" });
  // Opened again, it begins anew.
  if (typed.open !== open) setTyped({ open, text: "" });
  const amount = typedAmount(typed.text);
  const wrong = typedWrong(typed.text, least, most, rules);
  const ready = amount !== null && !wrong;
  const choose = () => {
    if (!ready) return;
    onChoose(amount);
    onClose();
  };
  return (
    <Sheet
      open={open} onClose={onClose} title="Another amount" note={`For ${name}, at least ${amountOf(least, rules)}`}
      footer={<Button testID="set-amount" wide disabled={!ready} label={ready ? `Use ${amountOf(amount, rules)}` : "Type an amount"} onPress={choose} />}
    >
      <Field
        testID="amount" autoFocus label={`Bid (${unitSuffix(rules)})`} value={typed.text} onChangeText={(text) => setTyped({ open, text })}
        keyboardType="number-pad" maxLength={14} returnKeyType="done" onSubmitEditing={choose} error={wrong}
        hint={amount === null ? undefined : (amountHint(typed.text, rules) ?? amountOf(amount, rules))}
      />
    </Sheet>
  );
}
