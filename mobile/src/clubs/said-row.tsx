import type { ComponentProps } from "react";
import { View } from "react-native";
import { Row } from "@/ui/list";
import { Press, SCROLL_DELAY } from "@/ui/press";

type Shown = Pick<ComponentProps<typeof Row>, "title" | "note" | "icon" | "lead" | "end" | "onPress">;

/** A row with something to say at its end too (a figure, a role): `Row` tells a screen reader its title and note only. */
export const SaidRow = ({ said, onPress, ...row }: Shown & { said: string }) =>
  onPress ? (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={onPress} accessibilityLabel={said}><Row {...row} /></Press>
  ) : (
    <View accessible accessibilityLabel={said}><Row {...row} /></View>
  );
