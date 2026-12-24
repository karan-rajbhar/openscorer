import { Clipboard, Linking } from "react-native";
import { toast } from "@/bridge/toast";
import { SUPPORT_EMAIL } from "~/lib/legal/text";

/** A mail to us, in the phone's own app for it. Without one the address is there to be put in somewhere else. */
export const writeToUs = () =>
  void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {
    Clipboard.setString(SUPPORT_EMAIL);
    toast.info("The address is copied", { description: `There is no mail app here. Write to ${SUPPORT_EMAIL} from wherever you read your mail.`, duration: 8000 });
  });
