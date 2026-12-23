import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Search as SearchIcon, Trophy } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import { Avatar, Crest } from "@/ui/avatar";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { ON_DRAG } from "@/ui/keyboard-room";
import { List, Row, SectionTitle } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { CouldNotLoad, Empty } from "@/ui/states";
import { useColors } from "@/ui/theme";
import { globalSearch } from "~/app/search/actions";
import { formatStatus } from "~/lib/cricket";

export default function Search() {
  const colors = useColors();
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);
  const found = useQuery({ queryKey: ["app", "search", q], queryFn: () => globalSearch(q), enabled: q.length >= 2 });
  const r = found.data;
  const none = r && !r.players.length && !r.teams.length && !r.matches.length && !r.clubs.length && !r.tournaments.length;
  return (
    <Screen keyboardDismissMode={ON_DRAG}>
      <SearchField autoFocus value={typed} onChange={setTyped} placeholder="Player, team, match, club" />
      {q.length < 2 ? <Empty icon={SearchIcon} title="Find anyone or anything" note="Type at least two letters." /> : null}
      {found.isLoading && <ActivityIndicator color={colors.brand} />}
      {found.error && !r ? <CouldNotLoad what="results" error={found.error} onRetry={() => void found.refetch()} /> : null}
      {none ? <Empty icon={SearchIcon} title={`Nothing found for "${q}"`} note="Try a shorter name." /> : null}
      {r?.players.length ? <><SectionTitle title="Players" /><List>{r.players.map((p) => <Row key={p.id} title={p.full_name} note={p.username ? `@${p.username}` : null} lead={<Avatar name={p.full_name} url={p.avatar_url} size={36} />} onPress={() => go(`/players/${p.id}`)} />)}</List></> : null}
      {r?.teams.length ? <><SectionTitle title="Teams" /><List>{r.teams.map((t) => <Row key={t.id} title={t.name} lead={<Crest name={t.name} short={t.short_name} url={t.logo_url} size={36} />} onPress={() => go(`/teams/${t.id}`)} />)}</List></> : null}
      {r?.matches.length ? <><SectionTitle title="Matches" /><List>{r.matches.map((m) => <Row key={m.id} icon={CalendarDays} title={m.title} note={m.result_description ?? formatStatus(m.status)} onPress={() => go(`/matches/${m.id}`)} />)}</List></> : null}
      {r?.clubs.length ? <><SectionTitle title="Clubs" /><List>{r.clubs.map((c) => <Row key={c.id} title={c.name} note={c.location} lead={<Crest name={c.name} short={c.short_name} url={c.logo_url} size={36} />} onPress={() => go(`/clubs/${c.id}`)} />)}</List></> : null}
      {r?.tournaments.length ? <><SectionTitle title="Tournaments" /><List>{r.tournaments.map((t) => <Row key={t.id} icon={Trophy} title={t.name} onPress={() => go(`/tournaments/${t.id}`)} />)}</List></> : null}
    </Screen>
  );
}
