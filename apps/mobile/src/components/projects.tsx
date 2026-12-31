import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { StatusMarkKind } from "@kumo-toban/backend/convex/lib/statusMark";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, SectionList, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { GroupHeader } from "@/components/group-header";
import { ProgressBar } from "@/components/progress-bar";
import { Segmented } from "@/components/segmented";
import { EmptyState, Sky } from "@/components/sky";
import { Text } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";
import { isOverdue, shortDate, useNow } from "@/lib/time";

type Project = FunctionReturnType<typeof api.projects.list>[number];

/** The web's names (PROJECT_STATUSES) and marks, in its order: what is moving first, what is over last. */
export const projectStatuses: Record<Project["status"], { name: string; mark: StatusMarkKind }> = {
  in_progress: { name: "In progress", mark: "progress" },
  planned: { name: "Planned", mark: "todo" },
  paused: { name: "Paused", mark: "canceled" },
  completed: { name: "Completed", mark: "done" },
  cancelled: { name: "Cancelled", mark: "canceled" },
};
const isFinished = (status: Project["status"]) => status === "completed" || status === "cancelled";

type Tab = "active" | "completed" | "all";

/** One group per status on the tab. Within it, the backend's (and the web's) order. `list` already drops archived projects. */
export function groupProjects(projects: Project[], tab: Tab) {
  return (Object.keys(projectStatuses) as Project["status"][])
    .filter((status) => tab === "all" || (tab === "active" ? !isFinished(status) : status === "completed"))
    .map((status) => ({ status, ...projectStatuses[status], data: projects.filter((project) => project.status === status) }))
    .filter((section) => section.data.length > 0);
}

/** "Due Oct 16", "Was Oct 1" once that has passed, or "Oct 13 to Dec 12" for one that is still planned. */
export function projectDates({ status, startDate, targetDate }: Pick<Project, "status" | "startDate" | "targetDate">, now: number) {
  if (targetDate === undefined) return startDate === undefined ? null : `From ${shortDate(startDate, now)}`;
  if (status === "planned" && startDate !== undefined) return `${shortDate(startDate, now)} to ${shortDate(targetDate, now)}`;
  return `${isOverdue(targetDate, now) || isFinished(status) ? "Was" : "Due"} ${shortDate(targetDate, now)}`;
}

/** "14 of 23 done"; cancelled issues are in neither number. */
export const progressText = (done: number, total: number) => (total === 0 ? "No issues yet" : `${done} of ${total} done`);

const emptyTitles: Record<Tab, string> = { active: "No active projects", completed: "Nothing completed yet", all: "No projects yet" };

/** Projects: the active workspace's projects, read-only. */
export function ProjectsScreen() {
  const colors = useColors();
  const { active } = useActiveWorkspace();
  const [tab, setTab] = useState<Tab>("active");
  const now = useNow();
  const projects = useQuery(api.projects.list, active ? { workspaceId: active._id } : "skip");
  const sections = groupProjects(projects ?? [], tab);

  return (
    <SectionList
      contentInsetAdjustmentBehavior="automatic"
      stickySectionHeadersEnabled={false}
      style={{ backgroundColor: colors.surface }}
      sections={sections}
      extraData={now}
      keyExtractor={(project) => project._id}
      ListHeaderComponent={
        <Sky title="Projects">
          <Segmented
            options={[
              ["active", "Active"],
              ["completed", "Completed"],
              ["all", "All"],
            ]}
            value={tab}
            onChange={setTab}
          />
        </Sky>
      }
      renderSectionHeader={({ section }) => (
        <GroupHeader title={section.name} count={section.data.length} mark={section.mark} first={section.status === sections[0]?.status} />
      )}
      ListEmptyComponent={projects && <EmptyState title={emptyTitles[tab]} text="Projects are made and changed on the web." />}
      renderItem={({ item }) => (
        <ProjectRow
          project={item}
          now={now}
          onOpen={() => router.push({ pathname: "/projects/[id]", params: { id: item._id, name: item.name } })}
        />
      )}
    />
  );
}

/** One row: the name, when it is due, how far along it is and who leads it. */
function ProjectRow({ project, now, onOpen }: { project: Project; now: number; onOpen: () => void }) {
  const colors = useColors();
  const { name, status, completedIssueCount: done, issueCount: total, lead } = project;
  const dates = projectDates(project, now);
  const progress = progressText(done, total);
  const label = [name, projectStatuses[status].name, progress, dates, lead?.name && `lead ${lead.name}`].filter(Boolean).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.hover : colors.surface, borderBottomColor: colors.line }]}
    >
      <View style={styles.line}>
        <Text variant="rowStrong" numberOfLines={2} style={styles.name}>
          {name}
        </Text>
        {dates && (
          <Text variant="smallMedium" color="text2">
            {dates}
          </Text>
        )}
      </View>
      <ProgressBar parts={[{ count: done, color: status === "completed" ? "green" : "sky" }]} total={total} />
      <View style={styles.line}>
        {lead && <Avatar person={lead} size={20} />}
        <Text variant="small" color="text2" numberOfLines={1} style={styles.name}>
          {lead?.name ?? "No lead"}
        </Text>
        <Text variant="small" color="text2">
          {progress}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: 9, paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: "row", alignItems: "center", gap: 7 },
  name: { flex: 1 },
});
