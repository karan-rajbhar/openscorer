import { Globe, Mail, MapPin, Phone, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Linking, ScrollView } from "react-native";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { toast } from "@/bridge/toast";
import { Press } from "@/ui/press";
import { useColors } from "@/ui/theme";
import type { Contact, ContactLink } from "./club";

const ICON: Partial<Record<Contact, LucideIcon>> = { call: Phone, email: Mail, map: MapPin, website: Globe };

const HANDSET = "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z";

/** The marks our icons do not have, drawn as lightly as they are. */
function Mark({ kind, color }: { kind: Contact; color: string }) {
  const line = { stroke: color, strokeWidth: 2, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      {kind === "instagram" ? (
        <><Rect x={2} y={2} width={20} height={20} rx={5} {...line} /><Circle cx={12} cy={12} r={4} {...line} /><Circle cx={17.5} cy={6.5} r={1.2} fill={color} /></>
      ) : kind === "youtube" ? (
        <><Rect x={2} y={5} width={20} height={14} rx={4} {...line} /><Path d="M10 9l5 3-5 3z" fill={color} /></>
      ) : kind === "x" ? (
        <Path fill={color} d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
      ) : (
        <><Path d="M3 21l1.6-5A9 9 0 1 1 8 19.5z" {...line} /><G transform="translate(7.2 6.8) scale(0.42)"><Path fill={color} d={HANDSET} /></G></>
      )}
    </Svg>
  );
}

const open = (link: ContactLink) =>
  void Linking.openURL(link.url).catch(() => toast.error(`${link.label} could not be opened on this phone.`));

/** How to reach a club: one round button for each way it has given, opening the phone's own app. One line, which slides when they are many. */
export function ContactRow({ links, children }: { links: readonly ContactLink[]; children?: ReactNode }) {
  const colors = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ alignItems: "center", gap: 10, paddingHorizontal: 16 }}>
      {children}
      {links.map((link) => {
        const Icon = ICON[link.kind];
        return (
          <Press key={link.kind} testID={`contact-${link.kind}`} onPress={() => open(link)} accessibilityLabel={link.label} accessibilityRole="link" hitSlop={4} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}>
            {Icon ? <Icon size={20} color={colors.onSoft} /> : <Mark kind={link.kind} color={colors.onSoft} />}
          </Press>
        );
      })}
    </ScrollView>
  );
}
