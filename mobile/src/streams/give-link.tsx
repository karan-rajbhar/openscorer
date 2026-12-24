import { Share2 } from "lucide-react-native";
import { Share } from "react-native";
import { Button } from "@/ui/button";

/** Into the app beside this one, or to the friend with the laptop: the phone's own sheet copies it too. The link by itself, so that it can be pasted as it comes. */
export const GiveLink = ({ link }: { link: string }) => (
  <Button testID="give-link" wide icon={Share2} label="Send or copy the link" onPress={() => void Share.share({ message: link }).catch(() => undefined)} />
);
