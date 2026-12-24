import { Award, Ellipsis, Plus } from "lucide-react-native";
import { View } from "react-native";
import type { Honour } from "@/data/club";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { honourWord } from "./club";
import type { ViewProps } from "./club-sheet";

/** The people a club remembers: a card each, the figure large. */
export function Honours({ d: { honours }, viewer, onView }: Omit<ViewProps, "onClose">) {
  const add = viewer?.isAdmin ? () => onView({ at: "add-honour" }) : undefined;
  if (!honours.length) return <Empty icon={Award} title="No honours yet" note="Its legends, record holders and champions will be here." action={add && "Add an honour"} onAction={add} />;
  return (
    <>
      {add ? <Button testID="new-honour" size="sm" look="soft" icon={Plus} label="Add an honour" onPress={add} /> : null}
      {honours.map((h) => <HonourCard key={h.id} honour={h} onMore={viewer?.isAdmin ? () => onView({ at: "drop-honour", honour: h }) : undefined} />)}
    </>
  );
}

/** Words that stand large on a narrow phone too. */
const LARGE = 14;

function HonourCard({ honour: h, onMore }: { honour: Honour; onMore?: () => void }) {
  const name = h.player?.full_name ?? "Someone";
  const kind = honourWord(h.category);
  // The kind says nothing new beside a title that is the same.
  const note = [h.title === kind ? null : kind, h.season_or_year].filter(Boolean).join(" · ");
  const inside = (
    <View style={{ padding: 16, paddingRight: onMore ? 4 : 16, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={name} url={h.player?.avatar_url} size={52} />
        <View style={{ flex: 1 }}>
          <T v="heading" numberOfLines={2}>{name}</T>
          <T v="label" c="onSoft" numberOfLines={3}>{h.title}</T>
          {note ? <T v="small" c="muted">{note}</T> : null}
        </View>
      </View>
      {h.record_metric ? <T v={h.record_metric.length > LARGE ? "heading" : "title"} figures>{h.record_metric}</T> : null}
      {h.description ? <T v="small" c="muted">{h.description}</T> : null}
    </View>
  );
  return (
    <Card style={{ flexDirection: "row", alignItems: "flex-start" }}>
      {h.player ? (
        <Press onPress={() => go(`/players/${h.player!.id}`)} accessibilityLabel={[name, h.title, note, h.record_metric, h.description].filter(Boolean).join(", ")} style={{ flex: 1, borderRadius: radius.lg }}>
          {inside}
        </Press>
      ) : <View style={{ flex: 1 }}>{inside}</View>}
      {onMore ? <View style={{ paddingTop: 12, paddingRight: 8 }}><IconButton icon={Ellipsis} label={`More for ${name}`} onPress={onMore} /></View> : null}
    </Card>
  );
}
