import { Shield } from "lucide-react-native";
import { useClubs } from "@/data/pages";
import { Crest } from "@/ui/avatar";
import { EntityCard } from "@/ui/entity";
import { go } from "@/ui/go";
import { ListPage } from "@/ui/list-page";

export default function Clubs() {
  const q = useClubs();
  return (
    <ListPage
      title="Clubs"
      rows={q.data} loading={q.isLoading} error={q.error} refetch={q.refetch}
      what="clubs" icon={Shield} search="Club or place"
      textOf={(c) => [c.name, c.short_name, c.location]}
      keyOf={(c) => c.id}
      render={(c) => (
        <EntityCard
          title={c.name}
          note={[c.location, c.team_count ? `${c.team_count} ${c.team_count === 1 ? "team" : "teams"}` : null].filter(Boolean).join(" · ")}
          lead={<Crest name={c.name} short={c.short_name} url={c.logo_url} size={48} />}
          onPress={() => go(`/clubs/${c.id}`)}
        />
      )}
    />
  );
}
