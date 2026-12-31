import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { CREW_LABELS } from "@kumo-toban/backend/convex/lib/crew";
import { type Role, ROLE_FIELDS, ROLE_NAMES } from "@kumo-toban/backend/convex/lib/roles";
import { useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { CheckRow, matches, SearchField } from "@/components/check-row";
import { useUpdateIssue } from "@/components/issue/update-issue";
import { SheetHeader, SheetTop } from "@/components/sheet";
import { useBackOnce } from "@/lib/back-once";

/**
 * "Who does Dev?": the workspace's members, searchable by name or email, under "Nobody",
 * which clears the Role. Picking goes straight back; a refusal shows the server's reason.
 */
export function RoleScreen() {
  const { issueId, role } = useLocalSearchParams<{ issueId: Id<"issues">; role: Role }>();
  const insets = useSafeAreaInsets();
  // Already loaded by the issue screen underneath.
  const issue = useQuery(api.issues.getForPhone, { issueId });
  const members = useQuery(api.members.list, issue ? { workspaceId: issue.workspaceId } : "skip");
  const update = useUpdateIssue(issueId);
  const [search, setSearch] = useState("");
  const back = useBackOnce();
  const field = ROLE_FIELDS.find(([key]) => key === role)?.[1];
  const current = issue?.roles[role]?._id ?? null;
  const people = (members ?? [])
    .flatMap((member) => (member.user ? [member.user] : []))
    .filter((person) => matches(search, person.name, person.email))
    .sort((a, b) => a.name.localeCompare(b.name));

  function pick(userId: Id<"users"> | null) {
    if (back() && userId !== current) void update(ROLE_NAMES[role], { [field!]: userId });
  }

  // Nothing until the issue is in, so "Nobody" isn't checked for a holder still loading; nor for a Role that isn't one.
  if (!issue || !field) return null;
  return (
    <View style={styles.screen}>
      <SheetTop>
        <SheetHeader title={`Who does ${CREW_LABELS[role]}?`} onClose={back} />
        <SearchField placeholder="Search people" value={search} onChange={setSearch} />
      </SheetTop>
      <FlatList
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 8 }}
        ListHeaderComponent={
          <CheckRow label="Nobody" checked={current === null} onPress={() => pick(null)}>
            <Avatar person={null} size={32} />
          </CheckRow>
        }
        data={people}
        keyExtractor={(person) => person._id}
        renderItem={({ item: person }) => (
          <CheckRow label={person.name} spoken={person.email} checked={person._id === current} onPress={() => pick(person._id)}>
            <Avatar person={person} size={32} solid />
          </CheckRow>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
