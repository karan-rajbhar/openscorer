import { ClipboardList, Layers, ScrollText, Shield, UsersRound, type LucideIcon } from "lucide-react-native";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { partPath, type Part } from "../links";
import type { LiveAuction } from "../use-live-auction";
import { PART_TITLE, partNote } from "./words";

const ICON: Record<Part, LucideIcon> = { rules: ScrollText, teams: Shield, players: UsersRound, categories: Layers, registration: ClipboardList };

/** The ways to the parts of the set-up. */
export const PartRows = ({ now, parts }: { now: LiveAuction; parts: readonly Part[] }) => (
  <List>
    {parts.map((part) => <Row key={part} testID={`part-${part}`} icon={ICON[part]} title={PART_TITLE[part]} note={partNote(part, now.auction, now.pool)} noteLines={0} onPress={() => go(partPath(now.id, part))} />)}
  </List>
);
