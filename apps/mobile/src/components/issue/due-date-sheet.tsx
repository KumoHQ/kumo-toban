import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { useUpdateIssue } from "@/components/issue/update-issue";
import { SheetHeader } from "@/components/sheet";
import { useBackOnce } from "@/lib/back-once";
import { useColors } from "@/lib/colors";
import { startOfDay, useNow } from "@/lib/time";

/**
 * The due-date menu's "Pick a date…": the native calendar, inline in a sheet on iOS
 * and Material's date dialog on Android. The picked day saves as its local midnight, as on the web.
 */
export function DueDateSheet() {
  const colors = useColors();
  const { issueId } = useLocalSearchParams<{ issueId: Id<"issues"> }>();
  // Already loaded by the issue screen underneath.
  const issue = useQuery(api.issues.getForPhone, { issueId });
  const update = useUpdateIssue(issueId);
  const now = useNow();
  const back = useBackOnce();
  // Gone or hidden: on Android this screen is see-through, so staying would block touches invisibly.
  useEffect(() => {
    if (issue === null) back();
  }, [issue, back]);
  if (!issue) return null;

  function pick(date: Date) {
    if (back()) void update("due date", { dueDate: startOfDay(date.getTime()) });
  }

  return (
    <View style={styles.sheet}>
      {/* Android's calendar is its own dialog. */}
      {Platform.OS === "ios" && <SheetHeader title="Due date" onClose={back} />}
      <View style={styles.calendar}>
        <DateTimePicker
          value={new Date(issue.dueDate ?? now)}
          display="inline"
          accentColor={colors.sky}
          onValueChange={(_event, date) => pick(date)}
          onDismiss={back}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingTop: 18, paddingBottom: 16 },
  calendar: { paddingHorizontal: 16 },
});
