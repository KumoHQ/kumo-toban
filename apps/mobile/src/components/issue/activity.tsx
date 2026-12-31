import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { type Change, changesOf, feedOf } from "@kumo-toban/backend/convex/lib/issueHistory";
import { ROLE_FIELDS } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { type ComponentRef, type Ref, useRef } from "react";
import { AccessibilityInfo, Alert, Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import type { History, Issue } from "@/components/issue/handoffs";
import { RichText } from "@/components/issue/rich-text";
import { markOf, StatusMark } from "@/components/marks";
import { Segmented } from "@/components/segmented";
import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";
import { alertError } from "@/lib/errors";
import { relativeTime } from "@/lib/time";

type Comment = FunctionReturnType<typeof api.comments.listByIssue>[number];

export type ActivityTab = "comments" | "history";

const deleteAction = [{ name: "delete", label: "Delete comment" }];

const changeIcons: Record<Change["kind"], SymbolViewProps["name"]> = {
  handoff: { ios: "arrow.right", android: "arrow_forward" },
  status: { ios: "circle", android: "circle" },
  created: { ios: "plus", android: "add" },
  moved: { ios: "arrow.left.arrow.right", android: "swap_horiz" },
  link: { ios: "link", android: "link" },
  field: { ios: "pencil", android: "edit" },
};

/** One line of History: "Tomas Lindqvist handed this to Ines Duarte (In progress)  Sep 16". */
function ChangeLine({ change, now }: { change: Change; now: number }) {
  const colors = useColors();
  const time = relativeTime(change.at, now);
  return (
    // Its own label: an SF Symbol would say "Right" first.
    <View accessible accessibilityLabel={`${change.actor} ${change.text}, ${time}`} style={styles.change}>
      <View style={styles.changeMark}>
        {change.kind === "status" && change.state ? (
          <StatusMark kind={markOf({ statusType: change.state.type, statusRole: change.state.role })} size={16} />
        ) : (
          <SymbolView name={changeIcons[change.kind]} size={14} tintColor={colors.text2} />
        )}
      </View>
      <Text variant="small" color="text2" style={styles.changeText}>
        <Text variant="smallMedium" color="text2">
          {change.actor}
        </Text>
        {` ${change.text}   ${time}`}
      </Text>
    </View>
  );
}

/**
 * The issue's Activity: its comments with the hand-offs between them, or its whole History. The
 * screen holds the tab, as sending a comment goes back to Comments. Opened at a comment, it hands the
 * screen that comment's view (`landedRef`) to measure, says when it lays out (`onLanded`) or History
 * hides it (`onLeave`), and moves screen-reader focus to it once. Long-pressing your own comment
 * deletes it, after a confirmation.
 */
export function IssueActivity({
  issue,
  history,
  commentId,
  tab,
  onTabChange,
  width,
  now,
  landedRef,
  onLanded,
  onLeave,
}: {
  issue: Issue;
  history: History;
  commentId?: string;
  tab: ActivityTab;
  onTabChange: (tab: ActivityTab) => void;
  /** The screen's content width. */
  width: number;
  now: number;
  landedRef: Ref<ComponentRef<typeof View>>;
  onLanded: () => void;
  onLeave: () => void;
}) {
  const colors = useColors();
  const comments = useQuery(api.comments.listByIssue, tab === "comments" ? { issueId: issue._id } : "skip");
  const me = useQuery(api.auth.getCurrentUser);
  const remove = useMutation(api.comments.remove);
  const landedMeta = useRef<ComponentRef<typeof View>>(null);
  const focused = useRef(false);

  const people = Object.fromEntries(ROLE_FIELDS.map(([role, field]) => [field, issue.roles[role]?.name]));
  const changes = history ? changesOf({ people, ...history }) : [];

  function landedRowLaidOut() {
    onLanded();
    if (focused.current || !landedMeta.current) return;
    focused.current = true;
    AccessibilityInfo.sendAccessibilityEvent(landedMeta.current, "focus");
  }

  function switchTab(next: ActivityTab) {
    onTabChange(next);
    if (next === "history") onLeave();
  }

  function confirmDelete(commentId: Id<"comments">) {
    Alert.alert("Delete comment?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          remove({ commentId }).catch((error) => alertError("Couldn't delete the comment", error));
        },
      },
    ]);
  }

  function renderComment(comment: Comment) {
    const isTarget = comment._id === commentId;
    // Deleting needs the same role as commenting; a demoted author can't.
    const own = issue.canComment && !!me && comment.authorId === me._id;
    const name = comment.author?.name ?? "Someone";
    const time = relativeTime(comment._creationTime, now);
    return (
      // Not one accessible element, so its mentions and images stay reachable; the delete action sits on the meta line.
      <Pressable
        key={comment._id}
        ref={isTarget ? landedRef : undefined}
        testID={`comment-${comment._id}`}
        accessible={false}
        onLongPress={own ? () => confirmDelete(comment._id) : undefined}
        onLayout={isTarget ? landedRowLaidOut : undefined}
        style={[styles.comment, isTarget && { backgroundColor: colors.sunken }]}
      >
        <Avatar person={comment.author ?? { _id: comment.authorId }} size={32} solid />
        <View style={styles.body}>
          <View
            ref={isTarget ? landedMeta : undefined}
            accessible
            accessibilityLabel={`${name}, ${time}`}
            accessibilityActions={own ? deleteAction : undefined}
            onAccessibilityAction={own ? (event) => event.nativeEvent.actionName === "delete" && confirmDelete(comment._id) : undefined}
            style={styles.meta}
          >
            <Text variant="uiStrong" numberOfLines={1} style={styles.name}>
              {name}
            </Text>
            <Text variant="small" color="text2">
              {time}
            </Text>
          </View>
          <RichText html={comment.body} width={width - avatarSpace} />
        </View>
      </Pressable>
    );
  }

  return (
    <View>
      <View style={styles.heading}>
        <Text accessibilityRole="header" variant="section">
          Activity
        </Text>
        <Segmented
          on="sheet"
          options={[
            ["comments", "Comments"],
            ["history", "History"],
          ]}
          value={tab}
          onChange={switchTab}
        />
      </View>
      {tab === "history" ? (
        changes.map((change) => <ChangeLine key={change.id} change={change} now={now} />)
      ) : comments?.length === 0 ? (
        <Text color="text2" style={styles.empty}>
          No comments yet
        </Text>
      ) : (
        comments &&
        feedOf(
          comments,
          changes.filter((change) => change.kind === "handoff"),
        ).map((entry) =>
          entry.comment ? renderComment(entry.comment) : entry.changes.map((change) => <ChangeLine key={change.id} change={change} now={now} />),
        )
      )}
    </View>
  );
}

// The comment's avatar, gap and padding.
const avatarSpace = 32 + 12;

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
  empty: { textAlign: "center", padding: 24 },
  comment: { flexDirection: "row", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  body: { flex: 1, gap: 2 },
  meta: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  name: { flexShrink: 1 },
  change: { flexDirection: "row", gap: 12, paddingVertical: 7, paddingHorizontal: 16 },
  // Centred under the avatars.
  changeMark: { width: 32, height: 18, alignItems: "center", justifyContent: "center" },
  changeText: { flex: 1 },
});
