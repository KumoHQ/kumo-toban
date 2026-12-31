import { CREW_LABELS, type Crew } from "@kumo-toban/backend/convex/lib/crew";
import { StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";

/** Lead, Design, Dev, QA, always in that order; whoever has the issue is lit up. The row's label says who. */
export function CrewStrip({ crew }: { crew: Crew }) {
  return (
    <View aria-hidden style={styles.strip}>
      {crew.slots.map(({ role, person }) => (
        <Avatar key={role} person={person} size={22} hasIt={role === crew.holder} />
      ))}
    </View>
  );
}

/** "Lead: Mara Osei. Dev: Ines Duarte, has it now." for a screen reader. */
export const crewText = ({ slots, holder }: Crew) =>
  slots.map(({ role, person }) => `${CREW_LABELS[role]}: ${person ? (person.name ?? "Unknown") : "nobody"}${role === holder ? ", has it now" : ""}`).join(". ");

const styles = StyleSheet.create({ strip: { flexDirection: "row", gap: 6 } });
