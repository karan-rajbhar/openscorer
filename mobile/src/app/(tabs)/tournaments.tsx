import { Trophy } from "lucide-react-native";
import { useTournaments } from "@/data/tournament";
import { Chip } from "@/ui/chip";
import { span } from "@/ui/dates";
import { EntityCard } from "@/ui/entity";
import { go } from "@/ui/go";
import { ListPage } from "@/ui/list-page";
import { formatStatus } from "~/lib/cricket";

export default function Tournaments() {
  const q = useTournaments();
  return (
    <ListPage
      title="Tournaments"
      from={q}
      what="tournaments" icon={Trophy} search="Tournament or ground"
      textOf={(t) => [t.name, t.venue]}
      keyOf={(t) => t.id}
      render={(t) => (
        <EntityCard
          title={t.name}
          note={[span(t.start_date, t.end_date), t.venue].filter(Boolean).join(" · ")}
          end={t.status ? <Chip label={formatStatus(t.status)} tone={t.status === "ongoing" ? "live" : "neutral"} /> : null}
          onPress={() => go(`/tournaments/${t.id}`)}
        />
      )}
    />
  );
}
