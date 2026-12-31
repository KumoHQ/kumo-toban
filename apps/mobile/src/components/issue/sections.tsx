import { api } from "@kumo-toban/backend/convex/_generated/api";
import { crewOf, holderIn, type Person } from "@kumo-toban/backend/convex/lib/crew";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { isDoneKind } from "@/components/issue-row";
import type { IssueLink } from "@/components/issue/fields";
import type { Issue } from "@/components/issue/handoffs";
import { markOf, StatusMark } from "@/components/marks";
import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";
import { alertError } from "@/lib/errors";
import { openLink } from "@/lib/links";

type Checklist = FunctionReturnType<typeof api.checklists.listByIssue>[number];
type Attachment = FunctionReturnType<typeof api.attachments.listByIssue>[number];
type Relation = FunctionReturnType<typeof api.issueRelations.listForPhone>[number];

/** The relation groups, in the order they show. */
const relationTitles: [Relation["type"], string][] = [
  ["blocked_by", "Blocked by"],
  ["blocks", "Blocks"],
  ["related", "Related"],
  ["duplicate", "Duplicate"],
];

const attachmentIcons: Record<Attachment["type"], SymbolViewProps["name"]> = {
  image: { ios: "photo", android: "image" },
  video: { ios: "film", android: "movie" },
  file: { ios: "doc", android: "description" },
  link: { ios: "link", android: "link" },
};

/** A titled block; the screen leaves out empty ones. */
function Section({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <View>
      <View accessible accessibilityRole="header" accessibilityLabel={detail ? `${title}, ${detail}` : title} style={styles.heading}>
        <Text variant="section">{title}</Text>
        {detail && (
          <Text color="text2" style={styles.count}>
            {detail}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

/** A line that opens something, from one edge of the page to the other. */
function LinkRow({ label, role = "button", onPress, children }: { label: string; role?: "button" | "link"; onPress: () => void; children: ReactNode }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.link, { borderBottomColor: colors.line, backgroundColor: pressed ? colors.hover : undefined }]}
    >
      {children}
    </Pressable>
  );
}

/** Checklists with their "2 of 5" counts. Editors tick items one at a time (`toggleItem`); the live query redraws them. */
export function Checklists({ checklists, editable }: { checklists: Checklist[]; editable: boolean }) {
  const toggleItem = useMutation(api.checklists.toggleItem);

  async function toggle(checklistId: Checklist["_id"], item: Checklist["items"][number]) {
    try {
      await toggleItem({ checklistId, itemId: item.id, completed: !item.completed });
    } catch (error) {
      alertError(item.completed ? "Couldn't untick the item" : "Couldn't tick the item", error);
    }
  }

  return checklists.map((checklist) => (
    <Section
      key={checklist._id}
      title={checklist.name}
      detail={`${checklist.items.filter((item) => item.completed).length} of ${checklist.items.length}`}
    >
      {checklist.items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="checkbox"
          accessibilityLabel={item.text}
          accessibilityState={{ checked: item.completed, disabled: !editable }}
          disabled={!editable}
          onPress={() => toggle(checklist._id, item)}
          style={styles.item}
        >
          <CheckBox checked={item.completed} />
          <Text variant="row" color={item.completed ? "text2" : "text"} style={styles.text}>
            {item.text}
          </Text>
        </Pressable>
      ))}
    </Section>
  ));
}

export function CheckBox({ checked }: { checked: boolean }) {
  const colors = useColors();
  return (
    <View aria-hidden style={[styles.box, { borderColor: checked ? colors.text : colors.control, backgroundColor: checked ? colors.text : undefined }]}>
      {checked && <SymbolView name={{ ios: "checkmark", android: "check" }} size={13} weight="bold" tintColor={colors.surface} />}
    </View>
  );
}

/** The attachments panel's rows: each opens in the in-app browser. */
export function Attachments({ attachments }: { attachments: Attachment[] }) {
  const colors = useColors();
  const openable = attachments.filter((attachment) => attachment.url);
  if (openable.length === 0) return null;
  return (
    <Section title="Attachments" detail={String(openable.length)}>
      {openable.map((attachment) => (
        <LinkRow key={attachment._id} role="link" label={attachment.name} onPress={() => openLink(attachment.url)}>
          <SymbolView name={attachmentIcons[attachment.type]} size={18} tintColor={colors.text2} />
          <Text variant="uiMedium" numberOfLines={1} style={styles.text}>
            {attachment.name}
          </Text>
        </LinkRow>
      ))}
    </Section>
  );
}

/** Sub-issues, one line each with whoever has it: tapping one opens it in this stack. */
export function SubIssues({
  issues,
  people,
  onOpenIssue,
}: {
  issues: Issue["subIssues"];
  people: Map<string, Person>;
  onOpenIssue: (issue: IssueLink) => void;
}) {
  if (issues.length === 0) return null;
  return (
    <Section title="Sub-issues" detail={`${issues.filter((issue) => issue.statusType === "completed").length} of ${issues.length}`}>
      {issues.map((issue) => {
        const holder = holderIn(crewOf(issue, people));
        const isOpen = !isDoneKind(issue.statusType);
        const who = holder && isOpen && `${holder.name ?? "Someone"} has it now`;
        return (
          <LinkRow key={issue._id} label={[`${issue.identifier} ${issue.title}`, issue.status, who].filter(Boolean).join(", ")} onPress={() => onOpenIssue(issue)}>
            <StatusMark kind={markOf(issue)} />
            <Text color="text2">{issue.identifier}</Text>
            <Text variant="uiMedium" color={isOpen ? "text" : "text2"} numberOfLines={1} style={styles.text}>
              {issue.title}
            </Text>
            {holder && <Avatar person={holder} size={24} />}
          </LinkRow>
        );
      })}
    </Section>
  );
}

/** Blocked by, Blocks, Related and Duplicate, each hidden when empty. */
export function Relations({ relations, onOpenIssue }: { relations: Relation[]; onOpenIssue: (issue: IssueLink) => void }) {
  return relationTitles.map(([type, title]) => {
    const issues = relations.filter((relation) => relation.type === type).map((relation) => relation.relatedIssue);
    if (issues.length === 0) return null;
    return (
      <Section key={type} title={title} detail={String(issues.length)}>
        {issues.map((issue) => (
          <LinkRow key={issue._id} label={`${issue.identifier} ${issue.title}`} onPress={() => onOpenIssue(issue)}>
            <Text color="text2">{issue.identifier}</Text>
            <Text variant="uiMedium" numberOfLines={1} style={styles.text}>
              {issue.title}
            </Text>
          </LinkRow>
        ))}
      </Section>
    );
  });
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  count: { fontVariant: ["tabular-nums"] },
  item: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 6, paddingHorizontal: 16 },
  box: { width: 22, height: 22, borderWidth: 1.5, borderRadius: 6, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  link: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1 },
});
