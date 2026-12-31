import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/button";
import { CheckRow, matches, SearchField } from "@/components/check-row";
import { markOf, StatusMark } from "@/components/marks";
import { SheetHeader, SheetTop } from "@/components/sheet";
import { Text } from "@/components/text";
import { useBackOnce } from "@/lib/back-once";
import { alertError } from "@/lib/errors";

/**
 * Move to Team: pick a Team, then one of its states, its default pre-selected as on
 * the web, then Move. It goes through `bulkMoveToTeam`, which keeps the identifier, so the issue
 * screen underneath just shows the new Team and state.
 */
export function MoveScreen() {
  const insets = useSafeAreaInsets();
  const { issueId } = useLocalSearchParams<{ issueId: Id<"issues"> }>();
  // Already loaded by the issue screen underneath.
  const issue = useQuery(api.issues.getForPhone, { issueId });
  const teams = useQuery(api.teams.list, issue ? { workspaceId: issue.workspaceId } : "skip");
  const [teamId, setTeamId] = useState<Id<"teams">>();
  const [picked, setPicked] = useState<string>();
  const [search, setSearch] = useState("");
  const [moving, setMoving] = useState(false);
  const states = useQuery(api.workflows.listByTeam, teamId ? { teamId } : "skip");
  const move = useMutation(api.issues.bulkMoveToTeam);
  const back = useBackOnce();

  const others = teams?.filter((team) => team._id !== issue?.teamId) ?? [];
  const team = others.find((other) => other._id === teamId);
  const status = picked ?? (states?.find((state) => state.isDefault) ?? states?.[0])?.name;

  async function confirm() {
    if (!team || !status) return;
    setMoving(true);
    try {
      await move({ issueIds: [issueId], targetTeamId: team._id, targetStatus: status });
      back();
    } catch (error) {
      setMoving(false);
      alertError("Couldn't move the issue", error);
    }
  }

  return (
    <View style={styles.screen}>
      <SheetTop>
        <SheetHeader title="Move to Team" onClose={back} />
        <SearchField placeholder="Search teams" value={search} onChange={setSearch} />
      </SheetTop>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 8 }}
      >
        {teams && others.length === 0 && (
          <Text color="text2" style={styles.padded}>
            No other teams available
          </Text>
        )}
        {others
          .filter((other) => matches(search, other.name))
          .map((other) => (
            <CheckRow
              key={other._id}
              label={other.name}
              checked={other._id === teamId}
              onPress={() => {
                setTeamId(other._id);
                setPicked(undefined);
              }}
            />
          ))}
        {team && (
          <>
            <Text accessibilityRole="header" variant="section" style={[styles.padded, styles.heading]}>
              Status there
            </Text>
            {states?.map((state) => (
              <CheckRow key={state._id} label={state.name} checked={state.name === status} onPress={() => setPicked(state.name)}>
                <StatusMark kind={markOf({ statusType: state.type, statusRole: state.role })} size={20} />
              </CheckRow>
            ))}
            <View style={[styles.padded, styles.button]}>
              <Button kind="primary" title={`Move to ${team.name}`} disabled={!status} busy={moving} onPress={confirm} />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  padded: { paddingHorizontal: 20 },
  heading: { paddingTop: 20, paddingBottom: 6 },
  button: { paddingTop: 16 },
});
