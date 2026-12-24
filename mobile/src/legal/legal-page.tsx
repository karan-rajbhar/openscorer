import { View } from "react-native";
import { Screen } from "@/ui/screen";
import { T } from "@/ui/text";
import { LAST_CHANGED, type LegalText } from "~/lib/legal/text";
import { WithLinks } from "./with-links";

/** The terms or the privacy policy: the site's own words (`~/lib/legal`), there without a signal too. */
export function LegalPage({ text }: { text: LegalText }) {
  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <T c="muted">{text.lead}</T>
        <T v="small" c="muted">Last changed on {LAST_CHANGED}</T>
      </View>
      {text.sections.map(({ title, body }) => (
        <View key={title} style={{ gap: 10, paddingTop: 12 }}>
          <T v="heading" accessibilityRole="header">{title}</T>
          {body.map((part, i) => (typeof part === "string" ? <WithLinks key={i} text={part} /> : part.map((item) => (
            <View key={item} style={{ flexDirection: "row", gap: 10 }}>
              <T c="muted" accessible={false} importantForAccessibility="no">•</T>
              <WithLinks text={item} style={{ flex: 1 }} />
            </View>
          ))))}
        </View>
      ))}
    </Screen>
  );
}
