import { requireOptionalNativeModule } from "expo";
import { useCanGoBack } from "expo-router";
import { useEffect } from "react";

/** `modules/back-preview`. Not on an iPhone, nor in an app built before it. */
const phone = requireOptionalNativeModule<{ onFirstPage: (yes: boolean) => Promise<void> }>("BackPreview");

/** On the first page a finger that goes back sees the home screen come, from Android 16 on. */
export function BackPreview() {
  const canGoBack = useCanGoBack();
  useEffect(() => void phone?.onFirstPage(!canGoBack), [canGoBack]);
  return null;
}
