import { useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { readNamesAgain } from "@/data/list-query";
import { sendPhoto } from "@/data/photos";
import { Avatar } from "@/ui/avatar";
import { Press } from "@/ui/press";
import { useColors } from "@/ui/theme";
import { removeProfilePhoto } from "~/app/players/actions";
import { useAuth } from "~/lib/auth";
import { PhotoSheet } from "./photo-sheet";

/** Your own photo: a tap changes it, and it is saved there and then. */
export function MyPhoto({ name, url, size = 84 }: { name: string; url: string | null; size?: number }) {
  const colors = useColors();
  const queries = useQueryClient();
  const { refreshUser } = useAuth();
  const [open, setOpen] = useState(false);
  /** Just saved from here: shown from the phone, with nothing to download. */
  const [just, setJust] = useState<{ uri: string | null } | null>(null);
  const shown = just ? just.uri : url;
  const saved = (uri: string | null) => {
    setJust({ uri });
    void refreshUser();
    void readNamesAgain(queries);
  };
  return (
    <>
      <View style={{ alignSelf: "center" }}>
        <Press testID="my-photo" shrink onPress={() => setOpen(true)} accessibilityLabel={shown ? "Change your photo" : "Add a photo of you"} style={{ borderRadius: size / 2 }}>
          <Avatar name={name} url={shown} size={size} />
        </Press>
        {/* Beside the button, not in it: Android cuts what is in it to its round shape. */}
        <View pointerEvents="none" style={{ position: "absolute", right: 0, bottom: 0, width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.background }}>
          <Camera size={15} color={colors.onPrimary} />
        </View>
      </View>
      <PhotoSheet
        open={open}
        onClose={() => setOpen(false)}
        hasPhoto={Boolean(shown)}
        onSave={async (cut) => {
          const problem = await sendPhoto({ kind: "player" }, cut);
          if (!problem) saved(cut.uri);
          return problem;
        }}
        onRemove={async () => {
          const { error } = await removeProfilePhoto();
          if (!error) saved(null);
          return error;
        }}
      />
    </>
  );
}
