import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CircleDot, TrendingDown, Trophy, Users } from "lucide-react-native";
import { Fragment } from "react";
import { useWindowDimensions, View } from "react-native";
import { Card, Divider } from "@/ui/card";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { TOUCH, useColors } from "@/ui/theme";
import { createClient } from "~/lib/firebase/client";
import type { Match } from "~/lib/match-types";
import { AwardCard } from "./award";
import { awardOf } from "./award-words";
import { bestOf } from "./best";
import { BestSides } from "./best-sides";
import { detailsOf } from "./details";
import { liveFiguresOf, waitingFor } from "./live-figures";
import { LiveNow } from "./live-now";
import { isLive } from "./match-words";
import { Meetings } from "./meetings";
import { turnsOf, type Turn } from "./turns";

/** What matters of a match now: the play itself, or who and what decided it; then the facts. */
export function Summary({ match }: { match: Match }) {
  // While balls are bowled the two at the crease come first, not the best so far.
  const playing = isLive(match) && !waitingFor(match) && liveFiguresOf(match) !== null;
  const award = awardOf(match);
  const best = playing ? [] : bestOf(match);
  const told = [...best.flatMap((s) => s.rows.map((r) => `${r.by}${r.id}`)), ...(award?.figures.map((f) => `${f.key}${award.userId}`) ?? [])];
  return (
    <>
      {isLive(match) && <LiveNow match={match} />}
      {award && <AwardCard match={match} award={award} />}
      <BestSides sides={best} />
      <Turns turns={turnsOf(match, told)} />
      <Details match={match} />
      {match.status === "scheduled" && <Meetings match={match} asked />}
    </>
  );
}

const ICON = { stand: Users, collapse: TrendingDown, bat: Trophy, ball: CircleDot };

function Turns({ turns }: { turns: Turn[] }) {
  if (turns.length === 0) return null;
  return (
    <>
      <SectionTitle title="Key moments" />
      <List>
        {turns.map(({ id, kind, title, note, playerId }) =>
          playerId ? <Row key={id} icon={ICON[kind]} title={title} note={note} onPress={() => go(`/players/${playerId}`)} /> : (
            <View key={id} accessible accessibilityLabel={`${title}. ${note}`.replace(/(\d)\/(\d)/g, "$1 for $2")}><Row icon={ICON[kind]} title={title} note={note} /></View>
          ))}
      </List>
    </>
  );
}

function Details({ match }: { match: Match }) {
  const colors = useColors();
  const label = { width: 84 * Math.min(useWindowDimensions().fontScale, 1.4) };
  const { facts, links } = detailsOf(match, useCreator(match));
  return (
    <>
      <SectionTitle title="Match details" />
      <Card style={{ overflow: "hidden" }}>
        <View style={{ padding: 16, gap: 12 }}>
          {facts.map(([name, value]) => (
            <View key={name} accessible accessibilityLabel={`${name}: ${value}`} style={{ flexDirection: "row", gap: 12 }}>
              <T v="small" c="muted" style={label}>{name}</T>
              <T v="small" style={{ flex: 1 }}>{value}</T>
            </View>
          ))}
        </View>
        {links.map((l) => (
          <Fragment key={l.label}>
            <Divider />
            <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => go(l.path)} accessibilityLabel={`${l.label}: ${l.name}`}>
              <View style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
                <T v="small" c="muted" style={label}>{l.label}</T>
                <T v="label" numberOfLines={2} style={{ flex: 1 }}>{l.name}</T>
                <ChevronRight size={18} color={colors.mutedText} />
              </View>
            </Press>
          </Fragment>
        ))}
      </Card>
    </>
  );
}

/** Who made the match: the same two sides may play twice on one day. Read only when they are in neither side. */
function useCreator(match: Match): { id: string; full_name: string } | null {
  const id = match.created_by;
  const known = [...(match.team1.team_players ?? []), ...(match.team2.team_players ?? [])].find((p) => p.user_id === id)?.user;
  const { data } = useQuery({
    queryKey: ["app", "creator", id],
    queryFn: async () => {
      const { data: user, error } = await createClient().from("users").select("id, full_name").eq("id", id!).maybeSingle();
      if (error) throw new Error(error.message);
      return (user as { id: string; full_name: string } | null) ?? null;
    },
    enabled: Boolean(id) && !known,
    staleTime: 60 * 60_000,
  });
  return id && known?.full_name ? { id, full_name: known.full_name } : data?.full_name ? data : null;
}
