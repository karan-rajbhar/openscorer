import { Check } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { useReducedMotion, ZoomIn } from "react-native-reanimated";
import { Medal } from "@/matches/award";
import { Avatar } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { isLong } from "@/ui/entity";
import { T } from "@/ui/text";
import type { NamedPlayer } from "~/lib/claims/types";
import { lastPlayedLine, tallyOf, teamsLine } from "./claims";

const PHOTO = 112;
const COUNT_MS = 900;

/** Counts up to it once, as a scoreboard does. */
function useCounted(to: number, counts: boolean): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!counts) return;
    const began = Date.now();
    let frame = requestAnimationFrame(function step() {
      const part = Math.min(1, (Date.now() - began) / COUNT_MS);
      setN(Math.round(to * (1 - (1 - part) ** 3)));
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [to, counts]);
  return counts ? n : to;
}

function Figure({ label, value, counts }: { label: string; value: number; counts: boolean }) {
  const shown = useCounted(value, counts);
  return (
    <View accessible accessibilityLabel={`${value} ${label}`} style={{ flex: 1, alignItems: "center" }}>
      <T v="title" figures numberOfLines={1} adjustsFontSizeToFit>{shown}</T>
      <T v="small" c="muted" numberOfLines={1}>{label}</T>
    </View>
  );
}

/**
 * Somebody and what they have done, large: known at a glance. `tag` is what is
 * asked or said of them. `now`: whose it all is by now, with a medal, and the
 * figures count up.
 */
export function Portrait({ player, tag, line, now }: { player: NamedPlayer; tag: string; line: string; now?: { name: string; photo?: string | null } }) {
  const counts = !useReducedMotion() && Boolean(now);
  const { name, photo } = now ?? player;
  const [teams, last, tally] = [teamsLine(player), lastPlayedLine(player), tallyOf(player)];
  const face = <Avatar name={name} url={photo} size={PHOTO} />;
  return (
    <View style={{ alignItems: "center", gap: 18, paddingTop: 12 }}>
      {now ? <Animated.View entering={ZoomIn}><Medal size={PHOTO} icon={Check}>{face}</Medal></Animated.View> : face}
      <View style={{ alignItems: "center", gap: 4 }}>
        <T v="strong" c="link" center accessibilityLiveRegion="polite">{tag}</T>
        <T v={isLong(name) ? "heading" : "title"} center accessibilityRole="header">{name}</T>
        {teams ? <T c="muted" center>{teams}</T> : null}
        {last ? <T v="small" c="muted" center>{last}</T> : null}
      </View>
      {tally.length ? (
        <Card style={{ alignSelf: "stretch", flexDirection: "row", paddingVertical: 16, paddingHorizontal: 8 }}>
          {tally.map(([label, value]) => <Figure key={label} label={label} value={value} counts={counts} />)}
        </Card>
      ) : null}
      <T center>{line}</T>
    </View>
  );
}
