import { Check, Copy, Share2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Clipboard, Share } from "react-native";
import { play } from "@/bridge/haptics";
import { Button } from "@/ui/button";

/** The link into the app beside this one, or to the friend with the laptop: by itself, so that it can be pasted as it comes. */
export function GiveLink({ link, first = "copy" }: { link: string; first?: "copy" | "send" }) {
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 2_500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    Clipboard.setString(link);
    play("tick");
    AccessibilityInfo.announceForAccessibility("Copied");
    setCopied((n) => n + 1);
  };
  const buttons = [
    <Button key="copy" testID="copy-link" wide look={first === "copy" ? "primary" : "soft"} icon={copied ? Check : Copy} label={copied ? "Copied" : "Copy the link"} onPress={copy} />,
    <Button key="send" testID="send-link" wide look={first === "send" ? "primary" : "soft"} icon={Share2} label="Send the link" onPress={() => void Share.share({ message: link })} />,
  ];
  return first === "copy" ? buttons : buttons.reverse();
}
