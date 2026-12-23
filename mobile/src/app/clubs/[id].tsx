import { useLocalSearchParams } from "expo-router";
import { Shield } from "lucide-react-native";
import { useState } from "react";
import { useClubMembers, useClubPage, type ClubPage } from "@/data/pages";
import { MatchCard } from "@/matches/match-card";
import { Avatar, Crest } from "@/ui/avatar";
import { Detail } from "@/ui/detail";
import { EntityHead } from "@/ui/entity";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { Swipe } from "@/ui/swipe";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", captain: "Captain", manager: "Manager" };

export default function Club() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Detail query={useClubPage(id)} what="club" icon={Shield}>{(d) => <Page {...d} />}</Detail>;
}

function Page({ club, teams, matches }: ClubPage) {
  const members = useClubMembers(club.id);
  const people = members.data?.members ?? [];
  const [tab, setTab] = useState<"matches" | "teams" | "members">("matches");
  const tabs = [
    { value: "matches", label: "Matches" },
    { value: "teams", label: `Teams ${teams.length}` },
    { value: "members", label: members.data ? `Members ${people.length}${members.data.more ? "+" : ""}` : "Members" },
  ] as const;
  return (
    <>
      <EntityHead title={club.name} note={club.location} lead={<Crest name={club.name} short={club.short_name} url={club.logo_url} size={72} />}>
        {club.description ? <T c="muted">{club.description}</T> : null}
      </EntityHead>
      <Segmented label="What to show" value={tab} onChange={setTab} items={tabs} />
      <Swipe items={tabs} value={tab} onChange={setTab} style={{ gap: 14 }}>
        {tab === "matches" && (matches.length ? matches.map((m) => <MatchCard key={m.id} match={m} />) : <T c="muted" center>No matches yet.</T>)}
        {tab === "teams" && (teams.length ? <List>{teams.map((t) => <Row key={t.id} title={t.name} lead={<Crest name={t.name} short={t.short_name} url={t.logo_url} size={36} />} onPress={() => go(`/teams/${t.id}`)} />)}</List> : <T c="muted" center>No teams yet.</T>)}
        {tab === "members" && (people.length ? <List>{people.map((m) => <Row key={m.id} title={m.user?.full_name ?? "Member"} note={ROLE[m.role] ?? null} lead={<Avatar name={m.user?.full_name ?? "Member"} url={m.user?.avatar_url} size={36} />} onPress={m.user ? () => go(`/players/${m.user!.id}`) : undefined} />)}</List> : loadState(members) === "loading" ? <Bone height={150} /> : loadState(members) === "failed" ? <CouldNotLoad what="members" error={members.error} onRetry={() => void members.refetch()} /> : <T c="muted" center>No members yet.</T>)}
      </Swipe>
    </>
  );
}
