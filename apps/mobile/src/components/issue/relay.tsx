import { CREW_LABELS } from "@kumo-toban/backend/convex/lib/crew";
import { handoffSteps, stageText } from "@kumo-toban/backend/convex/lib/handoff";
import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { isDoneKind } from "@/components/issue-row";
import type { History, Issue } from "@/components/issue/handoffs";
import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";

/** When each Role had the issue; nothing until its History is in. */
export const stepsOf = (issue: Issue, history: History) => (history ? handoffSteps({ issue, ...history }) : []);

/**
 * Lead, Design, Dev, QA: who had the issue, who has it and who gets it next. For editors
 * each cell opens that Role's picker.
 */
export function Relay({ issue, history, now }: { issue: Issue; history: History; now: number }) {
  const colors = useColors();
  const steps = stepsOf(issue, history);
  const roles = Object.keys(CREW_LABELS) as Role[];
  const stageOf = (role: Role) => steps.find((step) => step.role === role);
  return (
    <View style={[styles.card, { backgroundColor: colors.raised }]}>
      {roles.map((role, i) => {
        const person = issue.roles[role];
        const step = stageOf(role);
        const hasIt = step?.stage === "now";
        const text = step && stageText(step, isDoneKind(issue.statusType), now);
        const name = person ? person.name : "Nobody";
        /** The line between two people is dark once the first has passed the issue on. */
        const line = (from: Role | undefined) =>
          from && { backgroundColor: stageOf(from)?.stage === "past" ? colors.control : colors.line };
        return (
          <Pressable
            key={role}
            accessibilityRole={issue.canEdit ? "button" : undefined}
            accessibilityLabel={`${CREW_LABELS[role]}: ${name}${text ? `. ${text}` : ""}`}
            accessibilityHint={issue.canEdit ? "Changes who does it" : undefined}
            disabled={!issue.canEdit}
            onPress={() => router.push({ pathname: "/role", params: { issueId: issue._id, role } })}
            style={({ pressed }) => [
              styles.cell,
              hasIt && { backgroundColor: colors.selected, borderColor: colors.sun },
              pressed && { backgroundColor: colors.hover },
            ]}
          >
            <View style={styles.role}>
              <Text tight variant={hasIt ? "smallStrong" : "small"} color={hasIt ? "text" : "text2"}>
                {CREW_LABELS[role]}
              </Text>
              {step?.stage === "past" && <SymbolView name={{ ios: "checkmark", android: "check" }} size={11} weight="semibold" tintColor={colors.green} />}
            </View>
            <View style={styles.person}>
              <View style={[styles.line, line(roles[i - 1])]} />
              <Avatar person={person} size={32} hasIt={hasIt} />
              <View style={[styles.line, i < roles.length - 1 && line(role)]} />
            </View>
            <Text tight variant={hasIt ? "uiStrong" : "uiMedium"} color={person ? "text" : "text2"} numberOfLines={1}>
              {name?.split(" ")[0]}
            </Text>
            <Text tight variant={hasIt ? "smallMedium" : "small"} color={hasIt ? "text" : "text2"} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {text ?? " "}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", padding: 4, borderRadius: 16, borderCurve: "continuous" },
  cell: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 8, borderRadius: 12, borderCurve: "continuous", borderWidth: 1.5, borderColor: "transparent" },
  role: { flexDirection: "row", alignItems: "center", gap: 4 },
  person: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: 5, paddingTop: 4, paddingBottom: 6 },
  // Reaches the cell's edge, where the next cell's begins.
  line: { flex: 1, height: 2, marginHorizontal: -1.5 },
});
