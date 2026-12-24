import { useQueryClient } from "@tanstack/react-query";
import { Camera, Images } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import type { Club } from "@/data/club";
import { sendPhoto } from "@/data/photos";
import { PhotoSheet } from "@/photo/photo-sheet";
import { WIDE_HEIGHT, WidePicture } from "@/photo/wide-picture";
import { Crest } from "@/ui/avatar";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { removeClubBanner, removeClubLogo } from "~/app/clubs/actions";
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
      logo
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

/** On a picture that a tap changes. Beside the button, not in it: Android cuts what is in it to its shape. `out`: how far over its corner. */
function CameraBadge({ out }: { out: number }) {
  const colors = useColors();
  return (
    <View pointerEvents="none" style={{ position: "absolute", right: -out, bottom: -out, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.background }}>
      <Camera size={16} color={colors.onPrimary} />
    </View>
  );
}

const SIZE = 96;

/** The crest on an edit page: a tap changes it, and it is saved there and then. */
export function CrestPhoto({ of, name, short, url }: { of: CrestOf; name: string; short?: string | null; url: string | null }) {
  const [open, setOpen] = useState(false);
  const [just, setJust] = useState<{ uri: string | null } | null>(null);
  const shown = just ? just.uri : url;
  return (
    <>
      <View style={{ alignSelf: "center" }}>
        <Press testID="crest-photo" shrink onPress={() => setOpen(true)} accessibilityLabel={shown ? "Change the crest" : "Add a crest"} style={{ borderRadius: radius.md }}>
          <Crest name={name} short={short} url={shown} size={SIZE} />
        </Press>
        <CameraBadge out={8} />
      </View>
      <CrestSheet of={of} hasCrest={Boolean(shown)} open={open} onClose={() => setOpen(false)} onSaved={(uri) => setJust({ uri })} />
    </>
  );
}

/** The picture over the club's name, in the same way. */
export function WidePhoto({ club: { id, banner_url } }: { club: Club }) {
  const colors = useColors();
  const queries = useQueryClient();
  const [open, setOpen] = useState(false);
  const [just, setJust] = useState<{ uri: string | null } | null>(null);
  const shown = just ? just.uri : banner_url;
  const saved = (uri: string | null) => {
    setJust({ uri });
    void queries.invalidateQueries({ queryKey: ["app"] });
  };
  return (
    <>
      <View>
        <Press testID="wide-photo" onPress={() => setOpen(true)} accessibilityLabel={shown ? "Change the wide picture" : "Add a wide picture"} style={{ borderRadius: radius.lg }}>
          {shown ? <WidePicture url={shown} /> : (
            <View style={{ minHeight: WIDE_HEIGHT, borderRadius: radius.lg, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center", gap: 6, padding: 12 }}>
              <Images size={24} color={colors.onSoft} />
              <T v="label" c="onSoft" center>Add a wide picture</T>
            </View>
          )}
        </Press>
        {shown ? <CameraBadge out={-8} /> : null}
      </View>
      <PhotoSheet
        open={open}
        onClose={() => setOpen(false)}
        wide
        hasPhoto={Boolean(shown)}
        onSave={async (cut) => {
          const problem = await sendPhoto({ kind: "banner", id }, cut);
          if (!problem) saved(cut.uri);
          return problem;
        }}
        onRemove={async () => {
          const { error } = await removeClubBanner(id);
          if (!error) saved(null);
          return error;
        }}
      />
    </>
  );
}
