import { useQuery } from "@tanstack/react-query";
import { UsersRound } from "lucide-react-native";
import { Crest } from "@/ui/avatar";
import { EntityCard } from "@/ui/entity";
import { go } from "@/ui/go";
import { ListPage } from "@/ui/list-page";
import { createClient } from "~/lib/firebase/client";

interface Row { id: string; name: string; short_name: string | null; logo_url: string | null; club: { name: string } | null }

export default function Teams() {
  const q = useQuery({
    queryKey: ["app", "teams"],
    queryFn: async () => {
      const { data, error } = await createClient().from("teams").select("id, name, short_name, logo_url, created_at, club:clubs(id, name)").order("created_at", { ascending: false }).limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Row[];
    },
  });
  return (
    <ListPage
      rows={q.data} loading={q.isLoading} error={q.error} refetch={q.refetch}
      what="teams" icon={UsersRound} search="Team or club"
      textOf={(t) => [t.name, t.short_name, t.club?.name]}
      keyOf={(t) => t.id}
      render={(t) => <EntityCard title={t.name} note={t.club?.name} lead={<Crest name={t.name} short={t.short_name} url={t.logo_url} size={48} />} onPress={() => go(`/teams/${t.id}`)} />}
    />
  );
}
