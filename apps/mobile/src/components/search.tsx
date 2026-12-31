import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useConvex, useQuery } from "convex/react";
import { router, Stack, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import type { SearchBarCommands } from "react-native-screens";

import { GroupHeader } from "@/components/group-header";
import { IssueRow } from "@/components/issue-row";
import { EmptyState, Sky } from "@/components/sky";
import { Text, type } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";
import { errorMessage } from "@/lib/errors";
import { asIdentifier } from "@/lib/issue-link";
import { usePeople } from "@/lib/people";
import { useNow } from "@/lib/time";

/**
 * The field's text, and its trimmed text once typing pauses for 250 ms: the live queries read that,
 * so they don't re-run on every key. A blank field clears it at once, so it never searches.
 */
function useDebouncedText() {
  const [text, setText] = useState("");
  const [query, setDebounced] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function setQuery(next: string) {
    setText(next);
    clearTimeout(timer.current);
    const trimmed = next.trim();
    if (!trimmed) setDebounced("");
    else timer.current = setTimeout(() => setDebounced(trimmed), 250);
  }
  return [text, query, setQuery] as const;
}

/**
 * Search: issue titles in the active workspace, with a typed identifier's issue first.
 * iOS uses the header's native search bar, which the round search tab expects. Android's would cover
 * the header's avatar and +, so it gets a field above the list.
 */
export function SearchScreen() {
  const colors = useColors();
  const ios = Platform.OS === "ios";
  const { active } = useActiveWorkspace();
  const people = usePeople(active?._id);
  const now = useNow();
  const convex = useConvex();
  const searchBar = useRef<SearchBarCommands>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [text, query, setQuery] = useDebouncedText();
  const workspaceId = active?._id;
  const identifier = asIdentifier(query);
  // Both apply the private Team and Project check.
  const goTo = useQuery(api.issues.findByIdentifier, workspaceId && identifier ? { workspaceId, identifier } : "skip");
  const results = useQuery(api.search.searchIssues, workspaceId && query ? { workspaceId, query, limit: 25 } : "skip");
  // The server lists the exact match first too, and the Go-to row already shows it.
  const rows = (results ?? []).filter((issue) => issue._id !== goTo?._id);

  // A new query, workspace or visit makes a pending Go's lookup stale.
  const edits = useRef(0);
  useEffect(() => {
    edits.current += 1;
  }, [text, workspaceId]);
  // Set by a push or by leaving, until the screen is focused again: no second push, nor a late one.
  // Leaving also makes a pending Go stale, so coming back before it resolves doesn't open it.
  const away = useRef(false);
  useFocusEffect(
    useCallback(() => {
      away.current = false;
      return () => {
        away.current = true;
        edits.current += 1;
      };
    }, []),
  );
  // Android's field takes focus when the tab opens empty; iOS's search tab focuses its bar itself.
  useFocusEffect(
    useCallback(() => {
      if (!text) input.current?.focus();
    }, [text]),
  );

  /** Opens at the top; the issue screen marks the issue's notifications read. */
  function open({ _id, identifier, title }: { _id: Id<"issues">; identifier: string; title: string }) {
    if (away.current) return;
    away.current = true;
    searchBar.current?.blur();
    input.current?.blur();
    router.push({ pathname: "/search/issue/[id]", params: { id: _id, identifier, title } });
  }

  /** The keyboard's Go: a typed identifier's issue. A Go before the debounce looks it up now. */
  function submit(submitted: string) {
    const typed = asIdentifier(submitted);
    if (!workspaceId || !typed) return;
    if (typed === identifier && goTo !== undefined) {
      if (goTo) open(goTo);
      return;
    }
    const edit = edits.current;
    convex
      .query(api.issues.findByIdentifier, { workspaceId, identifier: typed })
      .then((issue) => {
        if (issue && edit === edits.current) open(issue);
      })
      .catch((error) => Alert.alert(`Couldn't open ${typed}`, errorMessage(error)));
  }

  return (
    <>
      {ios && (
        <Stack.Screen
          options={{
            headerSearchBarOptions: {
              ref: searchBar,
              placeholder: "Search issues",
              autoCapitalize: "none",
              hideWhenScrolling: false,
              onChangeText: (event) => setQuery(event.nativeEvent.text),
              onSearchButtonPress: (event) => submit(event.nativeEvent.text),
            },
          }}
        />
      )}
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: colors.surface }}
        data={rows}
        extraData={[now, people]}
        keyExtractor={(issue) => issue._id}
        ListHeaderComponent={
          <>
            <Sky title="Search">
              {!ios && (
                <View style={[styles.field, { backgroundColor: colors.raised }]}>
                  <SymbolView name={{ ios: "magnifyingglass", android: "search" }} size={20} tintColor={colors.text2} />
                  <TextInput
                    ref={input}
                    accessibilityLabel="Search issues"
                    placeholder="Search issues"
                    placeholderTextColor={colors.text3}
                    value={text}
                    onChangeText={setQuery}
                    onSubmitEditing={(event) => submit(event.nativeEvent.text)}
                    returnKeyType="go"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[type.body, styles.input, { color: colors.text }]}
                  />
                  {text ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12} onPress={() => setQuery("")}>
                      <SymbolView name={{ ios: "xmark", android: "close" }} size={20} tintColor={colors.text2} />
                    </Pressable>
                  ) : null}
                </View>
              )}
            </Sky>
            {goTo && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Go to ${goTo.identifier}, ${goTo.title}`}
                onPress={() => open(goTo)}
                style={({ pressed }) => [styles.goTo, { backgroundColor: colors.selected, opacity: pressed ? 0.7 : 1 }]}
              >
                <View style={styles.goToText}>
                  <Text variant="rowStrong">{`Go to ${goTo.identifier}`}</Text>
                  <Text numberOfLines={1} color="text2">
                    {goTo.title}
                  </Text>
                </View>
                <SymbolView name={{ ios: "arrow.right", android: "arrow_forward" }} size={18} tintColor={colors.text} />
              </Pressable>
            )}
            {rows.length > 0 && <GroupHeader title="Issues" count={rows.length} first={!goTo} />}
          </>
        }
        ListEmptyComponent={
          !query ? (
            <EmptyState title="Find an issue" text="Search titles, or type an identifier to go to it." />
          ) : results === undefined || (identifier && goTo === undefined) ? (
            <ActivityIndicator accessibilityLabel="Loading" color={colors.text2} style={styles.loading} />
          ) : goTo ? undefined : (
            <EmptyState title={`No issues match "${query}"`} text="It looks through the titles of open and finished issues." />
          )
        }
        renderItem={({ item }) => <IssueRow issue={item} people={people} now={now} onOpen={() => open(item)} />}
      />
    </>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderRadius: 24, paddingHorizontal: 16 },
  // As tall as its row: Android measures typed text as having no height.
  input: { flex: 1, alignSelf: "stretch", lineHeight: undefined, paddingVertical: 8 },
  goTo: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, marginHorizontal: 16, marginBottom: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14 },
  goToText: { flex: 1, gap: 2 },
  loading: { padding: 32 },
});
