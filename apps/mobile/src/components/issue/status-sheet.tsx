import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { CheckRow } from "@/components/check-row";
import { type Issue, useHandoffs } from "@/components/issue/handoffs";
import { markOf, StatusMark } from "@/components/marks";
import { SheetBody, SheetHeader } from "@/components/sheet";
import { Text } from "@/components/text";
import { useBackOnce } from "@/lib/back-once";

/** The Status picker: the Team's states in order, each with who gets the issue there. */
export function StatusSheet() {
  const { issueId } = useLocalSearchParams<{ issueId: Id<"issues"> }>();
  // Already loaded by the issue screen underneath.
  const issue = useQuery(api.issues.getForPhone, { issueId });
  return issue ? <States issue={issue} /> : null;
}

function States({ issue }: { issue: Issue }) {
  const { states, personIn, moveTo } = useHandoffs(issue);
  const back = useBackOnce();
  return (
    <SheetBody>
      <SheetHeader title="Status" onClose={back} />
      {states?.map((state) => {
        const isCurrent = state.name === issue.status;
        const person = personIn(state);
        const who = person && `${person.name?.split(" ")[0]} ${isCurrent ? "has" : "gets"} it`;
        return (
          <CheckRow
            key={state._id}
            label={state.name}
            spoken={who}
            checked={isCurrent}
            onPress={() => {
              if (back()) void moveTo(state);
            }}
            trailing={
              who && (
                <View style={styles.who}>
                  <Text tight color={isCurrent ? "text" : "text2"}>{who}</Text>
                  <Avatar person={person} size={24} hasIt={isCurrent} />
                </View>
              )
            }
          >
            <StatusMark kind={markOf({ statusType: state.type, statusRole: state.role })} size={20} />
          </CheckRow>
        );
      })}
    </SheetBody>
  );
}

const styles = StyleSheet.create({ who: { flexDirection: "row", alignItems: "center", gap: 10 } });
