import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { notificationText } from "@kumo-toban/backend/convex/lib/notificationText";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useRef, useState } from "react";
import { Pressable, SectionList, StyleSheet, View } from "react-native";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import { Avatar } from "@/components/avatar";
import { GroupHeader } from "@/components/group-header";
import { Segmented } from "@/components/segmented";
import { EmptyState, Sky } from "@/components/sky";
import { Text } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";
import { alertError } from "@/lib/errors";
import { relativeTime, useNow } from "@/lib/time";

type Notification = FunctionReturnType<typeof api.notifications.list>[number];

/** The Inbox: the active workspace's newest 50 notifications, or its newest 50 unread. What you haven't read comes first. */
export function InboxScreen() {
  const colors = useColors();
  const { active } = useActiveWorkspace();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const now = useNow();
  const notifications = useQuery(api.notifications.list, active ? { workspaceId: active._id, unreadOnly } : "skip");
  const markAsRead = useMutation(api.notifications.markAsRead);
  const markAllAsRead = useMutation(api.notifications.markAllAsRead);

  async function markRead(notificationId: Id<"notifications">) {
    try {
      await markAsRead({ notificationId });
    } catch (error) {
      alertError("Couldn't mark as read", error);
    }
  }

  async function markAllRead() {
    if (!active) return;
    try {
      await markAllAsRead({ workspaceId: active._id });
    } catch (error) {
      alertError("Couldn't mark all as read", error);
    }
  }

  /**
   * The issue screen marks the issue's notifications read, and opens at the comment a
   * comment or mention row names. A deleted issue has nothing to open.
   */
  function open({ _id, issueId, issueIdentifier, issueTitle, data }: Notification) {
    if (issueId && issueIdentifier !== null && issueTitle !== null) {
      const commentId: unknown = data?.commentId;
      router.push({
        pathname: "/issue/[id]",
        params: { id: issueId, identifier: issueIdentifier, title: issueTitle, ...(typeof commentId === "string" && { commentId }) },
      });
    } else {
      void markRead(_id);
    }
  }

  const unread = notifications?.filter((notification) => !notification.read) ?? [];
  const read = notifications?.filter((notification) => notification.read) ?? [];
  const sections = [
    { title: "New", count: unread.length, data: unread },
    { title: "Earlier", count: undefined, data: read },
  ].filter((section) => section.data.length > 0);

  return (
    <SectionList
      contentInsetAdjustmentBehavior="automatic"
      stickySectionHeadersEnabled={false}
      style={{ backgroundColor: colors.surface }}
      sections={sections}
      extraData={now}
      keyExtractor={(notification) => notification._id}
      ListHeaderComponent={
        <Sky title="Inbox">
          <View style={styles.bar}>
            <Segmented
              options={[
                [false, "All"],
                [true, "Unread"],
              ]}
              value={unreadOnly}
              onChange={setUnreadOnly}
            />
            {unread.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Mark all read" hitSlop={12} onPress={markAllRead} style={styles.markAll}>
                <SymbolView name={{ ios: "checkmark", android: "check" }} size={14} tintColor={colors.text2} />
                <Text tight variant="uiMedium" color="text2">
                  Mark all read
                </Text>
              </Pressable>
            )}
          </View>
        </Sky>
      }
      renderSectionHeader={({ section }) => <GroupHeader title={section.title} count={section.count} first={section.title === sections[0]?.title} />}
      ListEmptyComponent={
        notifications && <EmptyState title="You're all caught up" text="Comments, mentions and issues handed to you show up here." />
      }
      renderItem={({ item }) => (
        <NotificationRow notification={item} now={now} onOpen={() => open(item)} onMarkRead={() => markRead(item._id)} />
      )}
    />
  );
}

/** One row. Swiping an unread row left marks it read; screen readers get the same as an action. */
export function NotificationRow({
  notification,
  now,
  onOpen,
  onMarkRead,
}: {
  notification: Notification;
  /** The list's ticking clock, so the time shown keeps ageing. */
  now: number;
  onOpen: () => void;
  onMarkRead: () => void;
}) {
  const colors = useColors();
  const swipeable = useRef<SwipeableMethods>(null);
  const { actor, issueTitle, issueIdentifier, read, snippet } = notification;
  const name = actor?.name ?? "Someone";
  const did = notificationText(notification);
  const time = relativeTime(notification._creationTime, now);
  const label = [`${name} ${did}`, issueTitle && `${issueIdentifier} ${issueTitle}`, snippet, time, !read && "unread"].filter(Boolean).join(", ");
  return (
    <ReanimatedSwipeable
      ref={swipeable}
      enabled={!read}
      renderRightActions={() => (
        <View style={[styles.action, { backgroundColor: colors.sky }]}>
          <Text variant="uiStrong" color="onSky">
            Mark read
          </Text>
        </View>
      )}
      onSwipeableOpen={() => {
        onMarkRead();
        swipeable.current?.close();
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={read ? [] : [{ name: "markRead", label: "Mark read" }]}
        onAccessibilityAction={(event) => event.nativeEvent.actionName === "markRead" && onMarkRead()}
        onPress={onOpen}
        style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.hover : colors.surface, borderBottomColor: colors.line }]}
      >
        <Avatar person={actor ?? { _id: "" }} size={32} solid={!read} />
        <View style={styles.text}>
          <View style={styles.line}>
            <Text variant={read ? "row" : "rowStrong"} color={read ? "text2" : "text"} numberOfLines={2} style={styles.who}>
              {name} {did}
            </Text>
            <Text variant="small" color="text2">
              {time}
            </Text>
            {!read && <View style={[styles.dot, { backgroundColor: colors.sky }]} />}
          </View>
          {issueTitle && (
            <Text numberOfLines={1} color={read ? "text2" : "text"}>
              <Text color="text2">{issueIdentifier}</Text>
              {"  "}
              {issueTitle}
            </Text>
          )}
          {snippet && (
            <Text numberOfLines={2} color="text2">
              {snippet}
            </Text>
          )}
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  markAll: { flexDirection: "row", alignItems: "center", gap: 6 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 13, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1, gap: 3 },
  line: { flexDirection: "row", gap: 8 },
  who: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  action: { justifyContent: "center", paddingHorizontal: 20 },
});
