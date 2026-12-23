import { requireNativeView, requireOptionalNativeModule } from "expo";
import { useCanGoBack } from "expo-router";
import { useEffect } from "react";
import type { ViewProps } from "react-native";

/** `modules/back-preview`. Not on an iPhone, nor in an app built before it. */
const phone = requireOptionalNativeModule<{ onFirstPage: (yes: boolean) => Promise<void> }>("BackPreview");

/** On the first page a finger that goes back sees the home screen come, from Android 16 on. */
export function BackPreview() {
  const canGoBack = useCanGoBack();
  useEffect(() => void phone?.onFirstPage(!canGoBack), [canGoBack]);
  return null;
}

interface BackFingerProps extends ViewProps {
  /** How far the finger is, from 0 to 1. */
  onBackProgress: (e: { nativeEvent: { progress: number } }) => void;
  /** It turned round. */
  onBackCancel: () => void;
  onBack: () => void;
}

/** In a sheet's window: hears a finger that goes back all along its way, from Android 16 on. Before that only "back" itself is heard, by the window. */
export const BackFinger = phone ? requireNativeView<BackFingerProps>("BackPreview") : null;
