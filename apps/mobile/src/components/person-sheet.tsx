import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { Text } from "@/components/text";

/**
 * The person a mention names: avatar, name and email, from the workspace's members.
 * Someone who isn't a member any more keeps the name the mention was written with.
 */
export function PersonSheet() {
  const { id, name, workspaceId } = useLocalSearchParams<{ id: string; name?: string; workspaceId?: string }>();
  const members = useQuery(api.members.list, workspaceId ? { workspaceId: workspaceId as Id<"workspaces"> } : "skip");
  const person = members?.find((member) => member.userId === id)?.user;
  return (
    <View style={styles.sheet}>
      <Avatar person={person ?? { _id: id, name }} size={64} solid />
      <Text accessibilityRole="header" variant="title">
        {person?.name ?? name}
      </Text>
      {person?.email && (
        <Text selectable color="text2">
          {person.email}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { alignItems: "center", gap: 8, paddingTop: 32, paddingBottom: 48, paddingHorizontal: 16 },
});
