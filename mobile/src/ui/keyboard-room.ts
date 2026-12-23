import { useNavigation } from "expo-router";
import { createContext, useEffect, useState, type RefObject } from "react";
import { Dimensions, Keyboard, Platform, type HostInstance, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { covered, scrollFor } from "./keyboard-sums";

/** A list looked through is no longer typed in. */
export const ON_DRAG = Platform.OS === "android" ? "on-drag" : "none";

/** For the fields of a page: how much of it the keyboard covers, and the way to be seen above it. */
export const UnderKeyboard = createContext<{ room: number; reveal: (field: HostInstance) => void }>({ room: 0, reveal: () => undefined });

/**
 * Android lays the keyboard over the page and no longer makes the window
 * smaller for it: `room` is what a page adds at its end meanwhile. An iPhone
 * does it by itself (`automaticallyAdjustKeyboardInsets`), so there it is 0.
 */
export function useKeyboardRoom(page: RefObject<{ getNativeScrollRef: () => ScrollViewInstance | null | undefined } | null>) {
  const navigation = useNavigation();
  const { bottom: bar } = useSafeAreaInsets();
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const shown = Keyboard.addListener("keyboardDidShow", ({ endCoordinates: { height } }) => {
      // The tabs behind an open page hear it too, and have nothing to do.
      if (!navigation.isFocused()) return;
      page.current?.getNativeScrollRef()?.measureInWindow((_x, y, _width, tall) => {
        setRoom(covered(y + tall, { window: Dimensions.get("window").height, bar, height }));
      });
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => setRoom(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [navigation, page, bar]);
  const reveal = (field: HostInstance) => {
    const scroll = page.current?.getNativeScrollRef();
    const inside = scroll?.getInnerViewRef();
    if (!scroll || !inside) return;
    scroll.measureInWindow((_x, pageY, _width, tall) => {
      field.measureInWindow((_fieldX, y, _fieldWidth, height) => {
        field.measureLayout(inside, (_left, top) => {
          const to = scrollFor({ y, top, height }, { y: pageY, height: tall }, room);
          if (to !== null) scroll.scrollTo({ y: to });
        });
      });
    });
  };
  return { room, reveal };
}
