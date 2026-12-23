import { useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { sendPhoto } from "@/data/photos";
import { PhotoSheet } from "@/photo/photo-sheet";
import { Crest } from "@/ui/avatar";
import { Press } from "@/ui/press";
import { radius, useColors } from "@/ui/theme";
import { removeClubLogo } from "~/app/clubs/actions";
import { removeTeamLogo } from "~/app/teams/actions";

export interface CrestOf { kind: "club" | "team"; id: string }

interface CrestSheetProps {
  of: CrestOf;
  hasCrest: boolean;
  open: boolean;
  onClose: () => void;
  /** The new one from the phone itself, or null: taken away. */
  onSaved?: (uri: string | null) => void;
}

/** Takes or chooses a crest, and saves it. */
export function CrestSheet({ of, hasCrest, open, onClose, onSaved }: CrestSheetProps) {
  const queries = useQueryClient();
  const saved = (uri: string | null) => {
    onSaved?.(uri);
    // A team's stands beside its matches, and where a new one is set up.
    const areas = of.kind === "team" ? ["app", "matches", "matchWizardData", "matchWizardScope"] : ["app"];
    for (const area of areas) void queries.invalidateQueries({ queryKey: [area] });
  };
  return (
    <PhotoSheet
      open={open}
      onClose={onClose}
      title="Crest"
      hasPhoto={hasCrest}
      onSave={async (cut) => {
        const problem = await sendPhoto(of, cut);
        if (!problem) saved(cut.uri);
        return problem;
      }}
      onRemove={async () => {
        const { error } = await (of.kind === "club" ? removeClubLogo : removeTeamLogo)(of.id);
        if (!error) saved(null);
        return error;
      }}
    />
  );
}

const SIZE = 96;

/** The crest on an edit page: a tap changes it, and it is saved there and then. */
export function CrestPhoto({ of, name, short, url }: { of: CrestOf; name: string; short?: string | null; url: string | null }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [just, setJust] = useState<{ uri: string | null } | null>(null);
  const shown = just ? just.uri : url;
  return (
    <>
      <View style={{ alignSelf: "center" }}>
        <Press testID="crest-photo" shrink onPress={() => setOpen(true)} accessibilityLabel={shown ? "Change the crest" : "Add a crest"} style={{ borderRadius: radius.md }}>
          <Crest name={name} short={short} url={shown} size={SIZE} />
        </Press>
        {/* Beside the button, not in it: Android cuts what is in it to its shape. */}
        <View pointerEvents="none" style={{ position: "absolute", right: -8, bottom: -8, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.background }}>
          <Camera size={16} color={colors.onPrimary} />
        </View>
      </View>
      <CrestSheet of={of} hasCrest={Boolean(shown)} open={open} onClose={() => setOpen(false)} onSaved={(uri) => setJust({ uri })} />
    </>
  );
}
