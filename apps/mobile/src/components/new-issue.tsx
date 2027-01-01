import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { CREW_LABELS } from "@kumo-toban/backend/convex/lib/crew";
import { isRoleNeeded, startingState } from "@kumo-toban/backend/convex/lib/handoff";
import { ROLE_FIELDS } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { type Href, router, Stack, useLocalSearchParams, usePreventRemove } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Alert, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { Chip, MenuTrigger, pickMenu } from "@/components/chip";
import { priorities } from "@/components/issue-row";
import { dueMenu, FieldIcon, noneOrMenu, openCycles, priorityMenu } from "@/components/issue/fields";
import { markOf, PriorityMark, StatusMark } from "@/components/marks";
import { tabs } from "@/components/tab-stack";
import { TeamTile } from "@/components/team-tile";
import { Text, type } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { sessionKeys } from "@/lib/auth-client";
import { useBackOnce } from "@/lib/back-once";
import { useColors } from "@/lib/colors";
import { commentHtml } from "@/lib/comment-html";
import { alertError } from "@/lib/errors";
import { usePeople } from "@/lib/people";
import { dueText, startOfDay, useNow } from "@/lib/time";

/** What the form sets besides the text. Null is "None" where the project screen's would stand otherwise. */
type Values = Pick<FunctionArgs<typeof api.issues.create>, "priority" | "dueDate" | "cycleId" | "productLeadId" | "designerId" | "developerId" | "qaId"> & {
  teamId?: string;
  status?: string;
  projectId?: Id<"projects"> | null;
};

/** Quick-create's Team: the project screen's, else the last one created in, while still visible; else the first. */
export function defaultTeam<T extends { _id: string }>(teams: T[], projectTeamId: string | undefined, rememberedId: string | undefined) {
  return teams.find((team) => team._id === projectTeamId) ?? teams.find((team) => team._id === rememberedId) ?? teams[0];
}

/** The last Team created in, by workspace id, on this phone. Sign-out and a reinstall clear it. */
function lastTeams(): Record<string, string> {
  try {
    const stored = JSON.parse(SecureStore.getItem(sessionKeys().lastTeamKey) || "{}");
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

/**
 * Quick-create: a title and a plain-text description, then the Team, the fields and who does
 * what. The sheet closes once it is created and the issue opens in `tab`.
 */
export function NewIssueSheet() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string; teamId?: string; projectId?: string }>();
  const { active } = useActiveWorkspace();
  const workspace = active ? { workspaceId: active._id } : "skip";
  const teams = useQuery(api.teams.list, workspace);
  const projects = useQuery(api.projects.list, workspace);
  const cycles = useQuery(api.cycles.list, workspace);
  const people = usePeople(active?._id);
  const create = useMutation(api.issues.create);
  const back = useBackOnce();
  const now = useNow();
  const [remembered] = useState(() => (active ? lastTeams()[active._id] : undefined));
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [values, setValues] = useState<Values>({});
  const set = (changes: Values) => setValues((current) => ({ ...current, ...changes }));
  const [picksDate, setPicksDate] = useState(false);
  const [sending, setSending] = useState(false);
  const [untitled, setUntitled] = useState(false);
  /** Set before the first await, so Done and Create in one frame can't create twice. */
  const inFlight = useRef(false);
  const [discarded, setDiscarded] = useState(false);

  const team = teams && defaultTeam(teams, values.teamId ?? params.teamId, remembered);
  const states = useQuery(api.workflows.listByTeam, team ? { teamId: team._id } : "skip");
  const state = startingState(states, values.status);
  // Only a project the list offers, so what's sent is what's shown.
  const project = projects?.find((p) => p._id === (values.projectId === undefined ? params.projectId : values.projectId));
  const cycle = cycles?.find((c) => c._id === values.cycleId);
  const { priority = "none", dueDate } = values;
  const canCreate = !!team && projects !== undefined && !sending && title.trim() !== "";

  // Typed text isn't dropped unasked: Close, a swipe, Android back or a link that opens an issue asks
  // first. Not while creating, so the sheet closes once created.
  const draft = title.trim() !== "" || description.trim() !== "";
  usePreventRemove(draft && !sending && !discarded, ({ repeat }) =>
    Alert.alert("Discard this issue?", undefined, [
      { text: "Keep editing", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          setDiscarded(true);
          repeat();
        },
      },
    ]),
  );

  // Mid-create the sheet can't be dismissed (Close, swipe, Android back), so the issue always opens.
  useEffect(() => {
    if (!sending) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => subscription.remove();
  }, [sending]);

  async function submit() {
    if (!title.trim()) {
      setUntitled(true);
      AccessibilityInfo.announceForAccessibility("Add a title");
      return;
    }
    if (inFlight.current || !active || !team || !canCreate) return;
    inFlight.current = true;
    setSending(true);
    let created;
    try {
      created = await create({
        ...values,
        workspaceId: active._id,
        teamId: team._id,
        title: title.trim(),
        priority,
        type: "story",
        status: state?.name,
        projectId: project?._id,
        // The comment box's formatter: the web and MCP save the same <p>/<br> HTML, and no mentions here.
        description: commentHtml(description, []) || undefined,
      });
    } catch (error) {
      inFlight.current = false;
      setSending(false);
      alertError("Couldn't create the issue", error);
      return;
    }
    // Only a default for next time: a keychain failure mustn't read as a failed create.
    try {
      SecureStore.setItem(sessionKeys().lastTeamKey, JSON.stringify({ ...lastTeams(), [active._id]: team._id }));
    } catch {}
    const tab = tabs.includes(params.tab ?? "") ? params.tab : "(inbox)";
    const pathname = `${tab === "(inbox)" ? "" : `/${tab}`}/issue/[id]`;
    if (back()) router.push({ pathname, params: { id: created.issueId, identifier: created.identifier, title: title.trim() } } as Href);
  }

  return (
    // iOS shows a card below the status bar, and its scroll view makes room for the keyboard; Android a full page.
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === "android"} style={[styles.sheet, { paddingTop: Platform.OS === "ios" ? 14 : insets.top + 8 }]}>
      <Stack.Screen options={{ gestureEnabled: !sending }} />
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          disabled={sending}
          onPress={back}
          style={[styles.close, { backgroundColor: colors.sunken }]}
        >
          <SymbolView name={{ ios: "xmark", android: "close" }} size={16} weight="medium" tintColor={colors.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create issue"
          accessibilityState={{ disabled: !canCreate, busy: sending }}
          disabled={!canCreate}
          onPress={submit}
          style={({ pressed }) => [styles.create, { backgroundColor: colors.sun, opacity: canCreate || sending ? (pressed ? 0.7 : 1) : 0.5 }]}
        >
          {sending && <ActivityIndicator size="small" color={colors.onSun} />}
          <Text tight variant="uiStrong" color="onSun">
            Create issue
          </Text>
        </Pressable>
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        // Nothing to change while creating: create already has these values.
        pointerEvents={sending ? "none" : "auto"}
      >
        {teams && (
          <View style={styles.wrap}>
            <MenuTrigger
              label={`Team, ${team?.name ?? "None"}`}
              hint="Changes Team"
              menu={pickMenu(teams.map(({ _id, name }) => ({ id: _id as string, title: name })), team?._id, (teamId) => set({ teamId }))}
            >
              <View style={styles.team}>
                <TeamTile name={team?.name} />
                <Text variant="uiMedium">{team?.name}</Text>
                <SymbolView name={{ ios: "chevron.down", android: "expand_more" }} size={12} weight="semibold" tintColor={colors.text2} />
              </View>
            </MenuTrigger>
          </View>
        )}
        <View>
          <TextInput
            accessibilityLabel="Title"
            autoFocus
            editable={!sending}
            multiline
            submitBehavior="submit"
            placeholder="What needs doing?"
            placeholderTextColor={colors.text3}
            value={title}
            onChangeText={(text) => {
              setTitle(text.replace(/\n/g, " "));
              setUntitled(false);
            }}
            returnKeyType="done"
            onSubmitEditing={submit}
            style={[type.title, styles.title, { color: colors.text }]}
          />
          {untitled && (
            <Text accessibilityLiveRegion="polite" variant="small" color="red">
              Add a title
            </Text>
          )}
          <TextInput
            accessibilityLabel="Description"
            multiline
            editable={!sending}
            placeholder="Add a description"
            placeholderTextColor={colors.text3}
            value={description}
            onChangeText={setDescription}
            style={[type.body, styles.description, { color: colors.text }]}
          />
        </View>
        <View style={styles.chips}>
          {state && (
            <Chip field="Status" value={state.name} menu={pickMenu(states!.map(({ name }) => ({ id: name, title: name })), state.name, (status) => set({ status }))}>
              <StatusMark kind={markOf({ statusType: state.type, statusRole: state.role })} size={17} />
            </Chip>
          )}
          <Chip field="Priority" value={priority === "none" ? undefined : priorities[priority]} menu={priorityMenu(priority, (next) => set({ priority: next }))}>
            <PriorityMark priority={priority} />
          </Chip>
          {!!cycles?.length && (
            <Chip field="Cycle" value={cycle?.name} menu={noneOrMenu(openCycles(cycles), cycle?._id, (cycleId) => set({ cycleId: cycleId ?? undefined }))}>
              <FieldIcon field="cycle" />
            </Chip>
          )}
          {projects && (
            <Chip field="Project" value={project?.name} menu={noneOrMenu(projects, project?._id, (projectId) => set({ projectId }))}>
              <FieldIcon field="project" />
            </Chip>
          )}
          <Chip
            field="Due date"
            value={dueDate === undefined ? undefined : dueText(dueDate, now)}
            menu={dueMenu(
              dueDate,
              now,
              (next) => set({ dueDate: next ?? undefined }),
              () => {
                Keyboard.dismiss();
                setPicksDate(true);
              },
            )}
          >
            <FieldIcon field="due" />
          </Chip>
        </View>
        {picksDate && (
          // The calendar, here on iOS and in Material's dialog on Android.
          <DateTimePicker
            value={new Date(dueDate ?? now)}
            display="inline"
            accentColor={colors.sky}
            onValueChange={(_event, date) => {
              setPicksDate(false);
              set({ dueDate: startOfDay(date.getTime()) });
            }}
            onDismiss={() => setPicksDate(false)}
          />
        )}
        <View style={[styles.crew, { borderColor: colors.line }]}>
          {ROLE_FIELDS.map(([role, field]) => {
            const userId = values[field];
            const person = userId ? (people.get(userId) ?? { _id: userId }) : null;
            const name = person ? (person.name ?? "Unknown") : isRoleNeeded(states, role) ? "Add" : "Not needed";
            const choices = [...people.values()].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
            return (
              <View key={role} style={styles.cell}>
                <MenuTrigger
                  label={`${CREW_LABELS[role]}: ${person ? name : name === "Add" ? "nobody" : "not needed"}`}
                  hint="Changes who does it"
                  menu={pickMenu<string>(
                    [{ id: "none", title: "Nobody" }, ...choices.map((p) => ({ id: p._id, title: p.name ?? "Unknown" }))],
                    userId ?? "none",
                    (id) => set({ [field]: id === "none" ? undefined : (id as Id<"users">) }),
                  )}
                >
                  <View style={styles.cellContent}>
                    <Text tight variant="small" color="text2">
                      {CREW_LABELS[role]}
                    </Text>
                    <Avatar person={person} size={32} solid />
                    <Text tight variant={person ? "uiMedium" : "small"} color={person ? "text" : "text2"} numberOfLines={1}>
                      {person ? name.split(" ")[0] : name}
                    </Text>
                  </View>
                </MenuTrigger>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 10 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  create: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 18, borderRadius: 22 },
  content: { paddingHorizontal: 16, gap: 14 },
  wrap: { flexDirection: "row" },
  team: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 32 },
  title: { paddingVertical: 0 },
  description: { minHeight: 72, paddingTop: 10, paddingBottom: 0, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  crew: { flexDirection: "row", padding: 8, borderWidth: 1, borderRadius: 16, borderCurve: "continuous" },
  cell: { flex: 1, alignItems: "center" },
  // The native menu is as wide as what's in it. Four of these fit a 360 pt phone.
  cellContent: { width: 76, alignItems: "center", gap: 6, paddingVertical: 6 },
});
