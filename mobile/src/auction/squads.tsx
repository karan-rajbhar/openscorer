import { ChevronDown, ChevronUp } from "lucide-react-native";
import { Fragment, useState } from "react";
import { View } from "react-native";
import { Avatar, Crest } from "@/ui/avatar";
import { Divider } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { List, Row } from "@/ui/list";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { TOUCH, useColors } from "@/ui/theme";
import { describePlayer, squadMix, type AuctionSummary, type SquadPlayer, type TeamSummary } from "~/lib/auction/summary";
import type { AuctionRules, AuctionStatus } from "~/lib/auction/types";
import { priceOf, purseSaid, reachSaid } from "./words";

interface SquadsOf {
  sum: AuctionSummary;
  rules: AuctionRules;
  /** One's own teams, which come first. The first of them is open. */
  first?: readonly string[];
  /** The team that holds the bid. */
  holder?: string | null;
  /** What a team can still bid is said only while there is something to bid for. */
  status?: AuctionStatus;
  onPlayer?: (player: SquadPlayer) => void;
}

const NONE: readonly string[] = [];

/** The teams with what each has left; opened, whom it has and for how much. */
export function Squads({ sum, rules, first = NONE, holder = null, status = "live", onPlayer }: SquadsOf) {
  /** Undefined until somebody opens or closes one: whose team it is may be known later than the teams. */
  const [chosen, setChosen] = useState<string | null>();
  const open = chosen === undefined ? (first[0] ?? null) : chosen;
  const teams = [...sum.teams.filter((of) => first.includes(of.team.id)), ...sum.teams.filter((of) => !first.includes(of.team.id))];
  return (
    <List>
      {teams.map((of) => (
        <Squad
          key={of.team.id} of={of} rules={rules} mine={first.includes(of.team.id)} holds={of.team.id === holder} going={status === "live" || status === "paused"}
          open={of.team.id === open} onToggle={() => setChosen(of.team.id === open ? null : of.team.id)} onPlayer={onPlayer}
        />
      ))}
    </List>
  );
}

interface SquadOf extends Pick<SquadsOf, "rules" | "onPlayer"> {
  of: TeamSummary;
  mine: boolean;
  holds: boolean;
  going: boolean;
  open: boolean;
  onToggle: () => void;
}

function Squad({ of: { team, players, standing }, rules, mine, holds, going, open, onToggle, onPlayer }: SquadOf) {
  const colors = useColors();
  const Arrow = open ? ChevronUp : ChevronDown;
  const purse = purseSaid(standing, rules);
  const reach = going ? reachSaid(standing, rules, holds) : null;
  return (
    <>
      <Press
        testID={`squad-${team.name}`} unstable_pressDelay={SCROLL_DELAY} onPress={onToggle} accessibilityState={{ expanded: open }}
        accessibilityLabel={[team.name, mine && "Yours", purse, reach].filter(Boolean).join(", ")}
      >
        <View style={{ minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: holds ? colors.soft : undefined }}>
          <Crest name={team.name} short={team.short_name} url={team.logo_url} size={40} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 2 }}>
              <T v="strong" numberOfLines={2} style={{ flexShrink: 1 }}>{team.name}</T>
              {mine ? <Chip label="Yours" /> : null}
            </View>
            <T v="small" c="muted" figures>{purse}</T>
            {reach ? <T v={holds ? "label" : "small"} c={holds ? "onSoft" : "muted"} figures>{reach}</T> : null}
          </View>
          <Arrow size={20} color={colors.mutedText} />
        </View>
      </Press>
      {open ? (
        <View style={{ paddingLeft: 12, backgroundColor: colors.muted }}>
          {players.length === 0 ? <T v="small" c="muted" style={{ padding: 16 }}>Nobody yet</T>
            : players.some((p) => p.player?.role) ? <T v="small" c="muted" style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>{squadMix(players)}</T> : null}
          {players.map((p, i) => (
            <Fragment key={p.id}>
              {i ? <Divider inset={16} /> : null}
              <Row
                title={p.name} note={describePlayer(rules, p.player)} lead={<Avatar name={p.name} url={p.player?.avatar_url} size={36} />}
                end={<T v="label" figures>{priceOf(p, rules)}</T>} onPress={onPlayer && (() => onPlayer(p))}
              />
            </Fragment>
          ))}
        </View>
      ) : null}
    </>
  );
}
