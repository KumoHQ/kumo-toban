import type { api } from "@kumo-toban/backend/convex/_generated/api";
import { crewOf, holderIn, type Person } from "@kumo-toban/backend/convex/lib/crew";
import type { FunctionReturnType } from "convex/server";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";

import { CrewStrip } from "@/components/crew-strip";
import { markOf, type Priority, PriorityMark, StatusMark } from "@/components/marks";
import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";
import { dueText, isOverdue } from "@/lib/time";

type Issue = FunctionReturnType<typeof api.issues.getForPhone>;
/** What a row shows: a slim read's row (My issues, a Project's board, sub-issues) or a search hit. */
export type IssueRowData = Omit<NonNullable<Issue>["subIssues"][number], "statusType" | "statusColor"> & {
  statusType?: NonNullable<Issue>["statusType"];
};

/** The web's priority order and names, urgent first. */
export const priorities: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "No priority",
};

/** The finished kinds of Workflow state. */
export const isDoneKind = (type: IssueRowData["statusType"]) => type === "completed" || type === "cancelled";

/** One issue: its state's mark and title, then priority, identifier, due day and comments, and its crew with whoever has it lit up. */
export function IssueRow({
  issue,
  people,
  now,
  onOpen,
}: {
  issue: IssueRowData;
  people: Map<string, Person>;
  now: number;
  onOpen: () => void;
}) {
  const colors = useColors();
  const { identifier, title, status, priority, dueDate, commentCount = 0 } = issue;
  const crew = crewOf(issue, people);
  const due = dueDate === undefined ? null : dueText(dueDate, now);
  const late = isOverdue(dueDate, now) && !isDoneKind(issue.statusType);
  const holder = crew.holder && !isDoneKind(issue.statusType) && (holderIn(crew)?.name ?? "Someone");
  const label = [
    `${identifier} ${title}`,
    status,
    priority === "none" ? "No priority" : `${priorities[priority]} priority`,
    holder && `${holder} has it now`,
    due && `due ${due}${late ? ", overdue" : ""}`,
    commentCount > 0 && `${commentCount} ${commentCount === 1 ? "comment" : "comments"}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.hover : colors.surface, borderBottomColor: colors.line }]}
    >
      <View style={styles.mark}>
        <StatusMark kind={markOf(issue)} />
      </View>
      <View style={styles.text}>
        <Text variant="row" numberOfLines={2}>
          {title}
        </Text>
        <View style={styles.meta}>
          {priority !== "none" && <PriorityMark priority={priority} />}
          <Text variant="small" color="text2">
            {identifier}
          </Text>
          {due && (
            <Text variant="smallStrong" color={late ? "red" : "text"}>
              {due}
            </Text>
          )}
          {commentCount > 0 && (
            <View style={styles.comments}>
              <SymbolView name={{ ios: "bubble.left", android: "chat_bubble_outline" }} size={14} tintColor={colors.text2} />
              <Text variant="small" color="text2">
                {commentCount}
              </Text>
            </View>
          )}
          <View style={styles.space} />
          <CrewStrip crew={crew} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, paddingVertical: 13, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  mark: { paddingTop: 1.5 },
  text: { flex: 1, gap: 7 },
  // Large text sends the crew to a line of its own.
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, minHeight: 26 },
  comments: { flexDirection: "row", alignItems: "center", gap: 4 },
  space: { flex: 1 },
});
