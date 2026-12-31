import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useConvexAuth, useQuery } from "convex/react";
import { router, useLocalSearchParams, useNavigation, useRoute } from "expo-router";
import { StackActions, useNavigationState } from "expo-router/react-navigation";
import { useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { SignInScreen } from "@/components/sign-in-screen";
import { EmptyState } from "@/components/sky";
import { Text } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";
import { issueWebUrl } from "@/lib/issue-link";
import { openLink } from "@/lib/links";

/**
 * Where an issue's web link lands (lib/issue-link.ts). Signed out, it signs in first.
 * Then it finds the link's workspace among yours and the issue in it, switches to that workspace,
 * and leaves for the issue in the Inbox tab, opened at the top.
 */
export function OpenIssueScreen() {
  const colors = useColors();
  const { slug, identifier } = useLocalSearchParams<{ slug: string; identifier: string }>();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { workspaces, active, select } = useActiveWorkspace();
  const workspace = workspaces?.find((w) => w.slug === slug);
  // Null when it's missing, or in a private Team or Project you can't see.
  const issue = useQuery(api.issues.findByIdentifier, workspace ? { workspaceId: workspace._id, identifier } : "skip");
  const navigation = useNavigation();
  const routeKey = useRoute().key;
  // This screen's stack, as rendered: navigation.getState() can lag behind a link that just landed.
  const stack = useNavigationState((state) => state);
  const opened = useRef(false);

  useEffect(() => {
    if (!issue || !workspace || !active || opened.current) return;
    const index = stack.routes.findIndex((route) => route.key === routeKey);
    if (index === -1) return;
    // A newer link landed above this one: only the newest link navigates, so a slow older lookup can't
    // switch workspace or replace what the newer one shows.
    if (stack.routes.slice(index + 1).some((route) => route.name === stack.routes[index].name)) return;
    const tabs = stack.routes.findIndex((route) => route.name === "(tabs)");
    if (tabs !== -1 && index - tabs > 1) {
      // A screen in between (a quick-create draft asks before it goes): a copy of this screen takes the
      // place of the one just under it, then this one leaves. Keep editing shows the draft as it was,
      // and in its own workspace, since nothing has switched yet; Discard carries on in the copy.
      opened.current = true;
      const self = stack.routes[index];
      navigation.dispatch({ ...StackActions.replace(self.name, self.params), source: stack.routes[index - 1].key, target: stack.key });
      navigation.goBack();
      return;
    }
    // A switch returns every tab to its first screen, so the issue opens once it has landed.
    if (workspace._id !== active._id) {
      select(workspace._id);
      return;
    }
    opened.current = true;
    // Back to the tabs if they're under this screen, else in their place (a cold start); the anchor
    // puts the Inbox list under the issue either way.
    router.dismissTo(
      { pathname: "/issue/[id]", params: { id: issue._id, identifier: issue.identifier, title: issue.title } },
      { withAnchor: true },
    );
  }, [issue, workspace, active, select, stack, navigation, routeKey]);

  if (!isLoading && !isAuthenticated) return <SignInScreen />;

  const noAccess = workspaces !== undefined && !workspace;
  if (!noAccess && issue !== null) {
    return (
      <View style={[styles.opening, { backgroundColor: colors.surface }]}>
        <ActivityIndicator color={colors.text2} />
        <Text color="text2">{`Opening ${identifier}…`}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.content, { backgroundColor: colors.surface }]}>
      <EmptyState title={noAccess ? "You don't have access to this issue" : "Issue not found"}>
        {noAccess && <Button title="Open in browser" onPress={() => openLink(issueWebUrl(slug, identifier))} />}
        {/* A cold start has nothing under this screen: Close goes to Inbox. */}
        <Button title="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      </EmptyState>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: "center" },
  opening: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
});
