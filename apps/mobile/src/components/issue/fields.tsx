import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { router } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { StyleSheet, View } from "react-native";

import { Chip, type Menu, pickMenu } from "@/components/chip";
import { isDoneKind, priorities } from "@/components/issue-row";
import type { Issue } from "@/components/issue/handoffs";
import { useUpdateIssue } from "@/components/issue/update-issue";
import { markOf, type Priority, PriorityMark, StatusMark } from "@/components/marks";
import { useColors } from "@/lib/colors";
import { dueDateChoices, dueText, isOverdue } from "@/lib/time";

/** Enough of an issue to open it: its id, plus what the screen shows while it loads. */
export type IssueLink = { _id: string; identifier: string; title: string };

const typeNames: Record<Issue["type"], string> = { story: "Story", bug: "Bug", enhancement: "Enhancement", task: "Task" };

const fieldIcons = {
  due: { ios: "calendar", android: "calendar_today" },
  project: { ios: "square.stack.3d.up", android: "stacks" },
  cycle: { ios: "arrow.triangle.2.circlepath", android: "sync" },
  type: { ios: "tag", android: "sell" },
  parent: { ios: "arrow.turn.left.up", android: "subdirectory_arrow_left" },
} satisfies Record<string, SymbolViewProps["name"]>;

export function FieldIcon({ field }: { field: keyof typeof fieldIcons }) {
  const colors = useColors();
  return <SymbolView name={fieldIcons[field]} size={16} tintColor={colors.text2} />;
}

export const priorityMenu = (current: Priority, onPick: (priority: Priority) => void) =>
  pickMenu((Object.keys(priorities) as Priority[]).map((id) => ({ id, title: priorities[id] })), current, onPick);

/** Quick picks, any other day, and taking it off. */
export function dueMenu(current: number | undefined, now: number, onPick: (dueDate: number | null) => void, onOther: () => void): Menu {
  const choices = dueDateChoices(now);
  return {
    actions: [
      ...choices.map(({ title }) => ({ id: title, title })),
      { id: "pick", title: "Pick a date…" },
      ...(current === undefined ? [] : [{ id: "remove", title: "Remove", attributes: { destructive: true } }]),
    ],
    onSelect: (id) => {
      if (id === "pick") return onOther();
      const dueDate = id === "remove" ? null : choices.find((choice) => choice.title === id)?.time;
      if (dueDate !== undefined && dueDate !== (current ?? null)) onPick(dueDate);
    },
  };
}

/** The workspace's `items` to pick from, or none of them. */
export const noneOrMenu = <T extends string>(items: { _id: T; name: string }[], current: T | undefined, onPick: (id: T | null) => void) =>
  pickMenu<string>([{ id: "none", title: "None" }, ...items.map(({ _id, name }) => ({ id: _id, title: name }))], current ?? "none", (id) =>
    onPick(id === "none" ? null : (id as T)),
  );

/** The Cycles an issue can still go into. */
export const openCycles = <C extends { status: string }>(cycles: C[]) => cycles.filter((cycle) => cycle.status !== "completed");

/**
 * The issue's fields as chips. For editors (`issue.canEdit`, the server's rule) Status opens its
 * sheet and the others a menu, with the empty ones there to fill in; everyone else sees only what is set.
 */
export function IssueFields({ issue, now, onOpenIssue }: { issue: Issue; now: number; onOpenIssue: (issue: IssueLink) => void }) {
  const { parent, project, cycle, priority, dueDate, canEdit } = issue;
  const workspace = canEdit ? { workspaceId: issue.workspaceId } : "skip";
  const projects = useQuery(api.projects.list, workspace);
  const cycles = useQuery(api.cycles.list, workspace);
  const update = useUpdateIssue(issue._id);
  const due = dueDate === undefined ? undefined : dueText(dueDate, now);
  // Red, and said aloud, only while the issue is still open (as in the lists).
  const late = isOverdue(dueDate, now) && !isDoneKind(issue.statusType);

  return (
    <View style={styles.chips}>
      <Chip
        field="Status"
        value={issue.status}
        onPress={canEdit ? () => router.push({ pathname: "/status", params: { issueId: issue._id } }) : undefined}
      >
        <StatusMark kind={markOf(issue)} size={17} />
      </Chip>
      {(canEdit || priority !== "none") && (
        <Chip
          field="Priority"
          value={priority === "none" ? undefined : priorities[priority]}
          menu={canEdit ? priorityMenu(priority, (next) => update("priority", { priority: next })) : undefined}
        >
          <PriorityMark priority={priority} />
        </Chip>
      )}
      {(canEdit || due) && (
        <Chip
          field="Due date"
          value={due}
          spoken={late ? `${due}, overdue` : due}
          color={late ? "red" : undefined}
          menu={
            canEdit
              ? dueMenu(
                  dueDate,
                  now,
                  (next) => update("due date", { dueDate: next }),
                  () => router.push({ pathname: "/due-date", params: { issueId: issue._id } }),
                )
              : undefined
          }
        >
          <FieldIcon field="due" />
        </Chip>
      )}
      {(canEdit || project) && (
        <Chip
          field="Project"
          value={project?.name}
          menu={projects && noneOrMenu<Id<"projects">>(projects, project?._id, (projectId) => update("project", { projectId }))}
        >
          <FieldIcon field="project" />
        </Chip>
      )}
      {(cycle || !!cycles?.length) && (
        <Chip
          field="Cycle"
          value={cycle?.name}
          menu={cycles && noneOrMenu<Id<"cycles">>(openCycles(cycles), cycle?._id, (cycleId) => update("cycle", { cycleId }))}
        >
          <FieldIcon field="cycle" />
        </Chip>
      )}
      {issue.type !== "story" && (
        <Chip field="Type" value={typeNames[issue.type]}>
          <FieldIcon field="type" />
        </Chip>
      )}
      {parent && (
        <Chip
          field="Parent"
          value={parent.identifier}
          spoken={`${parent.identifier} ${parent.title}`}
          hint="Opens the parent issue"
          onPress={() => onOpenIssue(parent)}
        >
          <FieldIcon field="parent" />
        </Chip>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 } });
