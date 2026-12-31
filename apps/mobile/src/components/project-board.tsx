import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, ScrollView, SectionList, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { GroupHeader } from "@/components/group-header";
import { isDoneKind, IssueRow } from "@/components/issue-row";
import { markOf, StatusMark } from "@/components/marks";
import { ProgressBar } from "@/components/progress-bar";
import { progressText, projectDates, projectStatuses } from "@/components/projects";
import { EmptyState, Sky } from "@/components/sky";
import { newIssueInHeader } from "@/components/tab-stack";
import { Text } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { type Palette, useColors } from "@/lib/colors";
import { usePeople } from "@/lib/people";
import { useNow } from "@/lib/time";

type Board = NonNullable<FunctionReturnType<typeof api.projects.getBoard>>;

/**
 * The selected Team's issues by its Workflow states, in workflow order (getBoard sorts them), empty
 * states hidden. A state name the Team no longer has gets its own group, before the first done state,
 * so no issue is lost.
 */
export function groupBoard({ states, issues }: Pick<Board, "states" | "issues">) {
  const names = states.map((state) => state.name);
  const firstDone = states.findIndex((state) => isDoneKind(state.type));
  const unknown = issues.map((issue) => issue.status).filter((status) => !names.includes(status));
  names.splice(firstDone === -1 ? names.length : firstDone, 0, ...unknown);
  return [...new Set(names)]
    .map((name) => ({
      name,
      state: states.find((state) => state.name === name),
      issues: issues.filter((issue) => issue.status === name),
    }))
    .filter((group) => group.issues.length > 0);
}

/** A Project's board, one Team at a time. Milestones, Timeline, Members and Updates stay on the web. */
export function ProjectBoardScreen() {
  const colors = useColors();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const projectId = id as Id<"projects">;
  const { active } = useActiveWorkspace();
  const people = usePeople(active?._id);
  const now = useNow();
  const [picked, setPicked] = useState<Id<"teams"> | null>(null);
  /** Done groups opened, by `team/state name`, so another Team's start collapsed. */
  const [expanded, setExpanded] = useState<string[]>([]);
  // The list's subscription, still open under this screen, has the status, lead and target date.
  const project = useQuery(api.projects.list, active ? { workspaceId: active._id } : "skip")?.find((p) => p._id === id);
  // The default board: the Team with the most open issues, and the chips' counts while another Team loads.
  const board = useQuery(api.projects.getBoard, { projectId });
  // Pin the first default, so changing counts don't move the selection. A Team that leaves the board
  // falls back to the current default.
  if (board && !board.teams.some((team) => team._id === picked) && picked !== board.selectedTeamId) {
    setPicked(board.selectedTeamId);
  }
  /** The picked Team, when it isn't the default board's. */
  const otherTeam = picked !== board?.selectedTeamId ? picked : null;
  const teamBoard = useQuery(api.projects.getBoard, otherTeam ? { projectId, teamId: otherTeam } : "skip");
  const shown = otherTeam ? teamBoard : board;

  const sections = groupBoard(shown ?? { states: [], issues: [] }).map((group) => {
    const key = `${picked}/${group.name}`;
    const collapsible = isDoneKind(group.state?.type);
    const open = !collapsible || expanded.includes(key);
    return { ...group, key, collapsible, open, data: open ? group.issues : [] };
  });
  const toggle = (key: string) =>
    setExpanded((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));
  const title = project?.name ?? name;
  const dates = project && projectDates(project, now);

  return (
    <>
      <Stack.Screen
        options={{
          title: Platform.OS === "android" ? "" : title,
          headerLargeTitleEnabled: true,
          ...newIssueInHeader({ teamId: picked ?? board?.selectedTeamId ?? undefined, projectId }),
        }}
      />
      <SectionList
        contentInsetAdjustmentBehavior="automatic"
        stickySectionHeadersEnabled={false}
        style={{ backgroundColor: colors.surface }}
        sections={sections}
        extraData={[now, people]}
        keyExtractor={(issue) => issue._id}
        ListHeaderComponent={
          <>
            <Sky title={title}>
              {project && (
                <View style={styles.meta}>
                  <StatusMark kind={projectStatuses[project.status].mark} size={17} />
                  <Text variant="uiMedium">{projectStatuses[project.status].name}</Text>
                  {project.lead && (
                    <>
                      <Text color="text2">·</Text>
                      <Avatar person={project.lead} size={20} solid />
                      <Text variant="uiMedium">{project.lead.name}</Text>
                    </>
                  )}
                  {dates && (
                    <>
                      <Text color="text2">·</Text>
                      <Text variant="uiMedium">{dates}</Text>
                    </>
                  )}
                </View>
              )}
              {board && board.stats.total > 0 && <Progress stats={board.stats} />}
            </Sky>
            {board && board.teams.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.teams} contentContainerStyle={styles.chips}>
                {board.teams.map((team) => {
                  const isSelected = team._id === picked;
                  return (
                    <Pressable
                      key={team._id}
                      accessibilityRole="button"
                      accessibilityLabel={`${team.name ?? "Unknown team"}, ${team.openCount} open`}
                      accessibilityState={{ selected: isSelected }}
                      hitSlop={{ top: 3, bottom: 3 }}
                      onPress={() => setPicked(team._id)}
                      style={[
                        styles.chip,
                        { borderColor: isSelected ? colors.text : colors.line, backgroundColor: isSelected ? colors.text : colors.raised },
                      ]}
                    >
                      <Text variant="uiMedium" color={isSelected ? "surface" : "text"}>
                        {team.name ?? "Unknown team"}
                      </Text>
                      <Text color={isSelected ? "surface" : "text2"}>{team.openCount}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </>
        }
        renderSectionHeader={({ section }) => (
          <GroupHeader
            title={section.name}
            count={section.issues.length}
            mark={markOf({ statusType: section.state?.type, statusRole: section.state?.role })}
            {...(section.collapsible && { open: section.open, onToggle: () => toggle(section.key) })}
          />
        )}
        ListEmptyComponent={
          board === null ? (
            <EmptyState title="Project not found" text="It may have been deleted, or it is private." />
          ) : board?.teams.length === 0 ? (
            <EmptyState title="No issues in this project" text="Create one with the + button." />
          ) : undefined
        }
        renderItem={({ item }) => (
          <IssueRow
            issue={item}
            people={people}
            now={now}
            onOpen={() =>
              router.push({
                pathname: "/projects/issue/[id]",
                params: { id: item._id, identifier: item.identifier, title: item.title },
              })
            }
          />
        )}
      />
    </>
  );
}

/** How many of the project's issues are done, moving and not started, as a bar and in words. */
function Progress({ stats }: { stats: Board["stats"] }) {
  const colors = useColors();
  const { total, completed, inProgress } = stats;
  const parts: { count: number; color: keyof Palette; name: string }[] = [
    { count: completed, color: "green", name: "done" },
    { count: inProgress, color: "sky", name: "in progress" },
    { count: total - completed - inProgress, color: "control", name: "to do" },
  ];
  return (
    <View
      accessible
      accessibilityLabel={`${progressText(completed, total)}, ${inProgress} in progress`}
      style={[styles.progress, { backgroundColor: colors.raised }]}
    >
      <Text variant="uiStrong">{progressText(completed, total)}</Text>
      <ProgressBar parts={parts.slice(0, 2)} total={total} />
      <View style={styles.legend}>
        {parts.map(({ count, color, name }) => (
          <View key={name} style={styles.key}>
            <View style={[styles.dot, { backgroundColor: colors[color] }]} />
            <Text variant="small" color="text2">
              {count} {name}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7, paddingHorizontal: 4 },
  progress: { gap: 10, padding: 16, paddingVertical: 14, borderRadius: 16, borderCurve: "continuous" },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  // Up under the sheet's round corners.
  teams: { marginTop: -12 },
  chips: { gap: 8, paddingVertical: 12, paddingHorizontal: 16 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1 },
});
