import { api } from "@kumo-toban/backend/convex/_generated/api";
import { crewOf, type Person } from "@kumo-toban/backend/convex/lib/crew";
import { type Turn, TURNS, turnOf } from "@kumo-toban/backend/convex/lib/myIssues";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { router } from "expo-router";
import { useState } from "react";
import { SectionList } from "react-native";

import { GroupHeader } from "@/components/group-header";
import { IssueRow, priorities } from "@/components/issue-row";
import { EmptyState, Sky } from "@/components/sky";
import { WeekStrip } from "@/components/week-strip";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";
import { usePeople } from "@/lib/people";
import { useNow } from "@/lib/time";

type Issue = FunctionReturnType<typeof api.issues.listMine>[number];

const rank = Object.keys(priorities);

/**
 * My issues by whose turn it is, as on the web, each group by priority. The sort is stable, so the
 * backend's `sortOrder` breaks ties. Finished issues come last, completed before cancelled.
 */
export function groupIssues(issues: Issue[], me: string) {
  const none = new Map<string, Person>();
  const sorted = [...issues].sort(
    (a, b) => Number(a.statusType === "cancelled") - Number(b.statusType === "cancelled") || rank.indexOf(a.priority) - rank.indexOf(b.priority),
  );
  const turns = new Map(sorted.map((issue) => [issue, turnOf({ crew: crewOf(issue, none), statusType: issue.statusType ?? undefined, statusRole: issue.statusRole }, me)]));
  return (Object.keys(TURNS) as Turn[])
    .map((turn) => ({ turn, ...TURNS[turn], issues: sorted.filter((issue) => turns.get(issue) === turn) }))
    .filter((group) => group.issues.length > 0);
}

/** My issues: the active workspace's issues where you hold any Role, by whose turn it is. */
export function MyIssuesScreen() {
  const colors = useColors();
  const { active } = useActiveWorkspace();
  const [showFinished, setShowFinished] = useState(false);
  const now = useNow();
  const workspace = active ? { workspaceId: active._id } : "skip";
  const issues = useQuery(api.issues.listMine, workspace);
  const cycles = useQuery(api.cycles.list, workspace);
  const me = useQuery(api.auth.getCurrentUser);
  const people = usePeople(active?._id);
  const sections = groupIssues(me ? (issues ?? []) : [], me?._id ?? "").map((group) => ({
    ...group,
    data: group.turn === "finished" && !showFinished ? [] : group.issues,
  }));

  /** Opens at the top; the issue screen marks the issue's notifications read. */
  function open({ _id, identifier, title }: Issue) {
    router.push({ pathname: "/my-issues/issue/[id]", params: { id: _id, identifier, title } });
  }

  return (
    <SectionList
      contentInsetAdjustmentBehavior="automatic"
      stickySectionHeadersEnabled={false}
      style={{ backgroundColor: colors.surface }}
      sections={sections}
      extraData={[now, people]}
      keyExtractor={(issue) => issue._id}
      ListHeaderComponent={
        <Sky title="My issues">
          <WeekStrip issues={issues ?? []} cycles={cycles ?? []} now={now} />
        </Sky>
      }
      renderSectionHeader={({ section }) => (
        <GroupHeader
          title={section.label}
          count={section.issues.length}
          hint={section.hint}
          first={section.turn === sections[0]?.turn}
          {...(section.turn === "finished" && { open: showFinished, onToggle: () => setShowFinished(!showFinished) })}
        />
      )}
      ListEmptyComponent={
        issues && me ? <EmptyState title="Nothing with your name on it" text="Issues where you are the lead, designer, developer or QA show up here." /> : undefined
      }
      renderItem={({ item }) => <IssueRow issue={item} people={people} now={now} onOpen={() => open(item)} />}
    />
  );
}
