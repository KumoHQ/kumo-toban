import { daysAhead } from "@kumo-toban/backend/convex/lib/myIssues";
import { SymbolView } from "expo-symbols";
import { StyleSheet, View } from "react-native";

import { isDoneKind, type IssueRowData } from "@/components/issue-row";
import { markOf, StatusMark } from "@/components/marks";
import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";
import { isOverdue, startOfDay } from "@/lib/time";

// What fits side by side in a day: marks, the "+2" for the rest of them, and the Cycle's.
const slots = 3;

/** "2 due, Cycle 14 ends", said for a day. */
function dayText(due: number, overdue: number, cycles: string[]) {
  const parts = [due > 0 && `${due} due`, overdue > 0 && `${overdue} overdue`, ...cycles.map((name) => `${name} ends`)].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "nothing due";
}

/** Today and the four days after it: the marks of the open issues due then, and where a Cycle ends. Not drawn when there is nothing on it. */
export function WeekStrip({
  issues,
  cycles,
  now,
}: {
  issues: IssueRowData[];
  cycles: { name: string; endDate: number; status: string }[];
  now: number;
}) {
  const colors = useColors();
  const open = issues.filter((issue) => !isDoneKind(issue.statusType));
  const overdue = open.filter((issue) => isOverdue(issue.dueDate, now)).length;
  const days = daysAhead(open, cycles.filter((cycle) => cycle.status !== "completed"), now);
  if (!overdue && days.every((day) => day.issues.length === 0 && day.cycles.length === 0)) return null;
  return (
    <View style={styles.strip}>
      {days.map((day) => {
        const isToday = day.date === startOfDay(now);
        const late = isToday ? overdue : 0;
        const name = isToday ? "Today" : new Date(day.date).toLocaleDateString("en-US", { weekday: "short" });
        const room = slots - (day.cycles.length > 0 ? 1 : 0);
        const shown = day.issues.slice(0, day.issues.length > room ? room - 1 : room);
        const more = day.issues.length - shown.length;
        return (
          <View
            key={day.date}
            accessible
            accessibilityLabel={`${name} ${new Date(day.date).getDate()}, ${dayText(day.issues.length, late, day.cycles)}`}
            style={[styles.day, { backgroundColor: isToday ? colors.selected : colors.raised, borderColor: isToday ? colors.sun : "transparent" }]}
          >
            <Text tight variant={isToday ? "smallMedium" : "small"} color={isToday ? "text" : "text2"} numberOfLines={1} adjustsFontSizeToFit>
              {name}
            </Text>
            <View style={styles.number}>
              <Text tight variant="uiStrong">{new Date(day.date).getDate()}</Text>
              {late > 0 && (
                <Text tight variant="smallMedium" color="red" numberOfLines={1} adjustsFontSizeToFit style={[styles.tiny, styles.late]}>
                  {late} late
                </Text>
              )}
            </View>
            <View style={styles.marks}>
              {shown.map((issue) => (
                <StatusMark key={issue._id} kind={markOf(issue)} size={14} />
              ))}
              {more > 0 && (
                <Text tight variant="small" color="text2" style={styles.tiny}>
                  +{more}
                </Text>
              )}
              {day.cycles.length > 0 && (
                <SymbolView name={{ ios: "arrow.triangle.2.circlepath", android: "sync" }} size={13} tintColor={colors.text2} />
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: "row", gap: 6 },
  day: { flex: 1, minHeight: 72, paddingVertical: 7, paddingHorizontal: 9, borderRadius: 12, borderCurve: "continuous", borderWidth: 1.5 },
  number: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 3 },
  late: { flexShrink: 1 },
  marks: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 16 },
  tiny: { fontSize: 11, lineHeight: 14 },
});
