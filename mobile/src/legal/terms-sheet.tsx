import { router, usePathname } from "expo-router";
import { FileText, ShieldCheck } from "lucide-react-native";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { accept, keep } from "~/lib/legal/accepted";
import { isHome, useTermsQuestion } from "~/lib/legal/accepting";
import { ASK } from "~/lib/legal/words";

const ICON = { "/terms": FileText, "/privacy": ShieldCheck };

/** Asks whoever was signed in before there were terms, or before they changed. One for all pages: `asksOn` says where. */
export function TermsSheet() {
  const uid = useAuth().user?.id ?? null;
  const path = usePathname();
  const asks = useTermsQuestion(uid, path);
  const close = () => {
    keep({ away: true });
    if (!isHome(path)) router.dismissTo("/");
  };
  return (
    <Sheet open={asks} onClose={close} title={ASK.title} footer={<Button wide label={ASK.yes} testID="accept-terms" onPress={() => { if (uid) accept(uid); }} />}>
      <T c="muted">{ASK.note}</T>
      <List>
        {ASK.read.map(({ to, title, note }) => <Row key={to} testID={`read${to}`} icon={ICON[to]} title={title} note={note} onPress={() => go(to)} />)}
      </List>
      <T v="small" c="muted">{ASK.no("in Settings")}</T>
    </Sheet>
  );
}
