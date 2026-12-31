import Constants from "expo-constants";
import { Alert } from "react-native";

import { Text } from "@/components/text";
import { crashReportingEnabled, sendTestError } from "@/lib/crash";

/** The app's version. A hidden long-press sends a test error to Bugsink, only while reporting is on. */
export function VersionLabel() {
  return (
    <Text
      variant="small"
      color="text2"
      onLongPress={
        crashReportingEnabled()
          ? () =>
              // Asks first, so a stray long-press or a screen reader's exploring sends nothing.
              Alert.alert("Send a test error?", "It has no personal data, so we can check crash reporting works.", [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Send",
                  onPress: () => {
                    if (sendTestError()) Alert.alert("Test error sent");
                  },
                },
              ])
          : undefined
      }
    >
      Version {Constants.expoConfig?.version}
    </Text>
  );
}
