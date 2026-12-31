import type { MenuAction } from "@expo/ui/community/menu";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { dayNumber } from "@kumo-toban/backend/convex/lib/handoff";
import { useMutation, useQuery } from "convex/react";
import { type Href, router, Stack, useFocusEffect, useLocalSearchParams, usePathname } from "expo-router";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { MenuTrigger } from "@/components/chip";
import { isDoneKind } from "@/components/issue-row";
import { type ActivityTab, IssueActivity } from "@/components/issue/activity";
import { IssueBar } from "@/components/issue/comment-box";
import { type IssueLink, IssueFields } from "@/components/issue/fields";
import { type History, type Issue, useHistory } from "@/components/issue/handoffs";
import { Relay, stepsOf } from "@/components/issue/relay";
import { RichText, RichTextContext } from "@/components/issue/rich-text";
import { Attachments, Checklists, Relations, SubIssues } from "@/components/issue/sections";
import { EmptyState, Sky } from "@/components/sky";
import { TeamTile } from "@/components/team-tile";
import { Text } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";
import { alertError } from "@/lib/errors";
import { issueWebUrl } from "@/lib/issue-link";
import { showingIssue } from "@/lib/issue-on-screen";
import { openLink } from "@/lib/links";
import { usePeople } from "@/lib/people";
import { useNow } from "@/lib/time";

/**
 * The issue screen: who has the issue on top, then its fields, text and Activity, with the
 * comment box and the button that hands it on pinned to the bottom.
 * It loads by `id`; `identifier` and `title` only stand in while it loads. `commentId` opens it at
 * that comment. Opening an issue anywhere marks your notifications for it read.
 */
export function IssueScreen() {
  const colors = useColors();
  const { id, identifier, title, commentId } = useLocalSearchParams<{
    id: string;
    identifier?: string;
    title?: string;
    commentId?: string;
  }>();
  const issueId = id as Id<"issues">;
  const issue = useQuery(api.issues.getForPhone, { issueId });
  // The other reads only check the workspace, so they wait for the private Team/Project check above.
  const visible = issue ? { issueId } : "skip";
  const history = useHistory(issue);
  const checklists = useQuery(api.checklists.listByIssue, visible);
  const attachments = useQuery(api.attachments.listByIssue, visible);
  const relations = useQuery(api.issueRelations.listForPhone, visible);
  const { workspaces } = useActiveWorkspace();
  const people = usePeople(issue?.workspaceId);
  const markReadForIssue = useMutation(api.notifications.markReadForIssue);
  const now = useNow();
  const width = useWindowDimensions().width - 2 * padding;
  const pathname = usePathname();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Where the page really is scrolled to, from onScroll.
  const offset = useRef(0);
  // Landing on `commentId`: that comment's view, and the landing loop's state.
  const landed = useRef<ComponentRef<typeof View>>(null);
  const landing = useRef<{ since?: number; steadySince?: number; timer?: ReturnType<typeof setInterval>; done: boolean }>({
    done: false,
  });
  const [tab, setTab] = useState<ActivityTab>("comments");
  // The big title has gone under the header, so the header says it.
  const [scrolled, setScrolled] = useState(false);
  // After sending: follow the new comment to the bottom once it's laid out.
  const toEnd = useRef(false);

  useEffect(() => {
    const state = landing.current;
    return () => clearInterval(state.timer);
  }, []);

  // Each time the screen comes into view, so coming back to it marks what arrived meanwhile.
  useFocusEffect(
    useCallback(() => {
      markReadForIssue({ issueId }).catch((error) => alertError("Couldn't mark as read", error));
      // Its pushes don't banner while it's on screen.
      return showingIssue(issueId);
    }, [issueId, markReadForIssue]),
  );

  /** Another issue (parent, sub-issue, relation) opens in this tab's stack, at the top. */
  function openIssue(next: IssueLink) {
    const base = pathname.replace(/\/issue\/[^/]+$/, "");
    router.push({ pathname: `${base}/issue/[id]`, params: { id: next._id, identifier: next.identifier, title: next.title } } as Href);
  }

  /**
   * Lands on the comment and keeps it there until the scroll sticks. Sections and
   * images above it load late and only move it, and on a fast open a scroll can land short with no
   * later event to correct it. So from the comment's first layout this ticks every `tickMs`: it
   * measures the comment against the scroll content and scrolls there whenever the real offset
   * (onScroll) is more than 2 px off. It stops once the offset has matched for `steadyMs`, when you
   * drag or open History, or `settleMs` after it began. Layout and content-size changes tick at once.
   */
  function pin() {
    const state = landing.current;
    const content = scroll.current?.getInnerViewRef();
    if (state.done || !landed.current || !content) return;
    const time = Date.now();
    state.since ??= time;
    state.timer ??= setInterval(pin, tickMs);
    if (time - state.since > settleMs) return stopPinning();
    landed.current.measureLayout(content, (_x, y) => {
      if (state.done) return;
      const target = Math.max(0, y - 8);
      if (Math.abs(offset.current - target) > 2) {
        state.steadySince = undefined;
        scroll.current?.scrollTo({ y: target, animated: false });
      } else {
        state.steadySince ??= Date.now();
        if (Date.now() - state.steadySince >= steadyMs) stopPinning();
      }
    });
  }

  function stopPinning() {
    landing.current.done = true;
    clearInterval(landing.current.timer);
  }

  function contentSizeChanged() {
    pin();
    if (!toEnd.current) return;
    toEnd.current = false;
    scroll.current?.scrollToEnd();
  }

  function sent() {
    stopPinning();
    setTab("comments");
    toEnd.current = true;
    scroll.current?.scrollToEnd();
  }

  const slug = issue && workspaces?.find((workspace) => workspace._id === issue.workspaceId)?.slug;
  const webUrl = issue && slug ? issueWebUrl(slug, issue.identifier) : null;

  return (
    <View style={[styles.screen, { backgroundColor: colors.surface }]}>
      <ScrollView
        ref={scroll}
        testID="issue"
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
        onContentSizeChange={contentSizeChanged}
        onScroll={({ nativeEvent: { contentOffset } }) => {
          offset.current = contentOffset.y;
          setScrolled(contentOffset.y > compactAfter);
        }}
        scrollEventThrottle={16}
        onScrollBeginDrag={stopPinning}
        contentContainerStyle={styles.content}
      >
        <Stack.Screen
          options={{
            title: "",
            headerBackTitle: issue?.identifier ?? identifier,
            headerTitleAlign: "center",
            headerTitle: issue && scrolled ? () => <CompactTitle issue={issue} history={history} now={now} /> : undefined,
            // Opaque on iOS too, so the page doesn't show through the compact title.
            headerStyle: { backgroundColor: colors.chrome },
            headerRight: issue ? () => <IssueActions issue={issue} webUrl={webUrl} /> : undefined,
          }}
        />
        {issue === null ? (
          <EmptyState title="Issue not found" />
        ) : (
          <>
            <Sky>
              <View style={styles.top}>
                {issue && (
                  <View accessible accessibilityLabel={`${issue.teamName ?? "No team"}, ${issue.identifier}`} style={styles.where}>
                    <TeamTile name={issue.teamName} />
                    <Text variant="uiMedium">{issue.teamName}</Text>
                    <Text color="text2">{issue.identifier}</Text>
                  </View>
                )}
                <Text accessibilityRole="header" variant="title">
                  {issue?.title ?? title}
                </Text>
              </View>
              {issue && <Relay issue={issue} history={history} now={now} />}
            </Sky>
            {issue === undefined ? (
              <ActivityIndicator accessibilityLabel="Loading" color={colors.text2} style={styles.loading} />
            ) : (
              <RichTextContext value={{ webUrl, workspaceId: issue.workspaceId }}>
                <View style={[styles.padded, styles.fields]}>
                  <IssueFields issue={issue} now={now} onOpenIssue={openIssue} />
                </View>
                {issue.description ? (
                  <View style={styles.padded}>
                    <RichText html={issue.description} width={width} />
                  </View>
                ) : null}
                {checklists && <Checklists checklists={checklists} editable={issue.canEdit} />}
                {attachments && <Attachments attachments={attachments} />}
                <SubIssues issues={issue.subIssues} people={people} onOpenIssue={openIssue} />
                {relations && <Relations relations={relations} onOpenIssue={openIssue} />}
                <IssueActivity
                  issue={issue}
                  history={history}
                  commentId={commentId}
                  tab={tab}
                  onTabChange={setTab}
                  width={width}
                  now={now}
                  landedRef={landed}
                  onLanded={pin}
                  onLeave={stopPinning}
                />
              </RichTextContext>
            )}
          </>
        )}
      </ScrollView>
      {issue && <IssueBar issue={issue} onSent={sent} />}
    </View>
  );
}

/** The header once the title has scrolled away: who has the issue, its identifier, and how long. */
function CompactTitle({ issue, history, now }: { issue: Issue; history: History; now: number }) {
  const me = useQuery(api.auth.getCurrentUser);
  const step = stepsOf(issue, history).find(({ stage }) => stage === "now");
  const holder = step && !isDoneKind(issue.statusType) ? issue.roles[step.role] : null;
  return (
    <View accessible style={styles.compact}>
      {holder && <Avatar person={holder} size={26} hasIt />}
      <View>
        <Text tight variant="smallStrong" numberOfLines={1}>
          {issue.identifier}
        </Text>
        <Text tight variant="small" color="text2" numberOfLines={1} style={styles.compactText}>
          {holder && step?.at ? `With ${holder._id === me?._id ? "you" : holder.name.split(" ")[0]}, day ${dayNumber(step.at, now)}` : issue.status}
        </Text>
      </View>
    </View>
  );
}

/** Follow (followers hear about its comments and changes), and the rest behind •••. */
export function IssueActions({ issue, webUrl }: { issue: Issue; webUrl: string | null }) {
  const colors = useColors();
  const issueId = issue._id;
  const following = useQuery(api.issueSubscriptions.isFollowing, { issueId });
  const follow = useMutation(api.issueSubscriptions.follow);
  const unfollow = useMutation(api.issueSubscriptions.unfollow);

  async function toggle() {
    try {
      await (following ? unfollow : follow)({ issueId });
    } catch (error) {
      alertError(following ? "Couldn't unfollow" : "Couldn't follow", error);
    }
  }

  const more = [
    ...(webUrl ? [{ id: "web", title: "Open on web", image: icon("safari") }] : []),
    ...(issue.canEdit ? [{ id: "move", title: "Move to Team…", image: icon("arrow.left.arrow.right") }] : []),
  ];
  return (
    <View style={styles.actions}>
      {following !== undefined && (
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Follow"
          accessibilityState={{ checked: following }}
          onPress={toggle}
          style={styles.action}
        >
          <SymbolView
            name={following ? { ios: "bell.fill", android: "notifications_active" } : { ios: "bell", android: "notifications" }}
            size={20}
            tintColor={colors.text}
          />
        </Pressable>
      )}
      {more.length > 0 && (
        <MenuTrigger
          label="More"
          menu={{
            actions: more,
            onSelect: (id) => {
              if (id === "move") router.push({ pathname: "/move", params: { issueId } });
              else if (webUrl) openLink(webUrl);
            },
          }}
        >
          <View style={styles.action}>
            <SymbolView name={{ ios: "ellipsis", android: "more_horiz" }} size={20} tintColor={colors.text} />
          </View>
        </MenuTrigger>
      )}
    </View>
  );
}

// Android's menu takes only drawables, so its items go without a picture.
const icon = (name: MenuAction["image"]) => (Platform.OS === "ios" ? name : undefined);

const padding = 16;
// How far down the title is gone under the header.
const compactAfter = 56;
// Landing on a comment: how often it checks, how long the offset must hold, and when it gives up.
const tickMs = 100;
const steadyMs = 500;
const settleMs = 6000;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 22, paddingBottom: 24 },
  top: { gap: 6, paddingHorizontal: 4 },
  where: { flexDirection: "row", alignItems: "center", gap: 7 },
  padded: { paddingHorizontal: padding },
  // Up under the sheet's round corners.
  fields: { marginTop: -14 },
  loading: { padding: 32 },
  compact: { flexDirection: "row", alignItems: "center", gap: 9 },
  compactText: { fontSize: 12, lineHeight: 15 },
  actions: { flexDirection: "row" },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
