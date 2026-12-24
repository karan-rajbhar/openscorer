import { Field } from "@/ui/field";
import { Sheet } from "@/ui/sheet";
import { unitSuffix } from "~/lib/auction/format";
import { MAX_CATEGORY_NAME, type RulesChange } from "~/lib/auction/rules";
import type { AuctionCategory, AuctionRules } from "~/lib/auction/types";
import type { LiveAuction } from "../use-live-auction";
import { checkCategory, formOf } from "./categories-words";
import { amountSaid, whyNotNow } from "./rules-words";
import { NUMBER, SaveFoot, useSheetForm } from "./sheet-form";

interface CategorySheetOf {
  now: LiveAuction;
  rules: AuctionRules;
  /** Null: a new one. */
  category: AuctionCategory | null;
  open: boolean;
  /** Something is on its way to the server. */
  busy: boolean;
  onSave: (change: RulesChange) => void;
  onClose: () => void;
}

/** What a category is called, where its players start and how many of them a team may have. */
export function CategorySheet({ now, rules, category, open, busy, onSave, onClose }: CategorySheetOf) {
  const { typed: form, tried, set, refuse, goTo, hold } = useSheetForm(open, formOf(category, rules));
  const why = whyNotNow(now, "categories");
  const { change, there, wrong } = checkCategory(rules, category?.id ?? null, form);
  const said = tried ? wrong : null;
  const save = () => {
    if (busy || why) return;
    if (there) onClose();
    else if (wrong) refuse(wrong);
    else onSave(change);
  };
  const field = (name: keyof typeof form) => ({
    testID: `category-${name}`, ref: hold(name), value: form[name], onChangeText: (text: string) => set({ [name]: text }), error: said?.field === name ? said.message : null,
  });
  return (
    <Sheet
      open={open} onClose={onClose} title={category ? "Change this category" : "A new category"}
      footer={<SaveFoot testID="save-category" why={why} wrong={said?.field === null ? said.message : null} busy={busy} onSave={save} />}
    >
      <Field {...field("name")} label="Name" placeholder="Captains" autoFocus={!category} maxLength={MAX_CATEGORY_NAME} autoCapitalize="words" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => goTo("base_price")} />
      <Field {...field("base_price")} {...NUMBER} label={`Base price (${unitSuffix(rules)})`} hint={amountSaid(form.base_price, rules) ?? "Where bidding starts for its players"} />
      <Field {...field("max_per_team")} {...NUMBER} maxLength={2} label="Most for each team" hint="Leave it empty for no limit" />
    </Sheet>
  );
}
