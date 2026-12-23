import { TriangleAlert } from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import { describeError, reportClientError } from "~/lib/report-error";
import { Empty } from "./states";
import { useColors } from "./theme";

/** A screen that broke: said so, reported, and offered again. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const colors = useColors();
  useEffect(() => {
    reportClientError({ kind: "boundary", ...describeError(error) });
  }, [error]);
  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.background }}>
      <Empty
        icon={TriangleAlert}
        title="Something went wrong"
        note="Balls you have scored are safe on this phone."
        action="Try again"
        onAction={() => void retry()}
      />
    </View>
  );
}
