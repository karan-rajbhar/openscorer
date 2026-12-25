import { Fragment } from "react";
import { View } from "react-native";
import type { CupMatch, TournamentPage } from "@/data/tournament";
import { P } from "@/matches/score-picture";
import { PictureView } from "@/share/picture-view";
import { PictureFace } from "@/ui/avatar";
import { Tabs } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useTimesToSend } from "~/lib/hooks/useTimesToSend";
import { timesText, type Times } from "~/lib/timetable-moves";
import { tournamentUrl } from "./share";

export const ALL_BEGAN = <T c="muted">Every match has begun.</T>;

/** When the matches to come are played, for the group: a picture, or the same in words. */
export function SendTimesView({ d: { tournament: t, matches }, onClose }: { d: TournamentPage; onClose: () => void }) {
  const { days, day, chooseDay, times } = useTimesToSend(matches);
  if (!times.days.length) return ALL_BEGAN;
  return (
    <>
      {days.length > 0 ? <View style={{ marginHorizontal: -16 }}><Tabs items={days.map((value) => ({ value, label: value }))} value={day} onChange={chooseDay} /></View> : null}
      <PictureView called="the times" says={`The times of ${t.name}`} message={timesText(t.name, times, tournamentUrl(t.id, "matches"))} inWords width={400} onClose={onClose}>
        <Timetable name={t.name} times={times} />
      </PictureView>
    </>
  );
}

function Timetable({ name, times: { ground, days } }: { name: string; times: Times<CupMatch> }) {
  const colors = useColors();
  return (
    <>
      <View style={{ paddingHorizontal: 4 }}>
        <P v="heading" numberOfLines={2}>{name}</P>
        {ground ? <P v="small" c="muted" numberOfLines={2}>{ground}</P> : null}
      </View>
      {days.map(({ day, matches }) => (
        <View key={day} style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, overflow: "hidden" }}>
          <P v="label" style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.muted }}>{day}</P>
          {matches.map(({ match: m, time, afterMidnight, label, where }) => {
            const said = [label, where].filter(Boolean).join(", ");
            return (
              <Fragment key={m.id}>
                {afterMidnight ? <P v="tiny" c="muted" style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.muted }}>After midnight</P> : null}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <P v="strong" figures style={{ width: 48 }}>{time}</P>
                  <View style={{ flex: 1, gap: 4 }}>
                    {said ? <P v="tiny" c="muted" numberOfLines={2}>{said.charAt(0).toUpperCase() + said.slice(1)}</P> : null}
                    {[m.team1, m.team2].map((team) => (
                      <View key={team.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <PictureFace name={team.name} short={team.short_name} url={team.logo_url} size={22} />
                        <P v="label" numberOfLines={2} style={{ flex: 1 }}>{team.name}</P>
                      </View>
                    ))}
                  </View>
                </View>
              </Fragment>
            );
          })}
        </View>
      ))}
    </>
  );
}
