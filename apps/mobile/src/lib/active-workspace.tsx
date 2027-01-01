import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import * as SecureStore from "expo-secure-store";
import { createContext, use, useEffect, useState, type ReactNode } from "react";

import { sessionKeys } from "@/lib/auth-client";

export type PhoneWorkspace = FunctionReturnType<typeof api.workspaces.listForPhone>[number];

/** Launch rule: the last-used workspace while the user can still open it, else the first. */
export function chooseWorkspace<W extends { _id: string }>(workspaces: W[], storedId: string | null) {
  return workspaces.find((w) => w._id === storedId) ?? workspaces[0];
}

const ActiveWorkspaceContext = createContext<{
  /** Undefined while loading or signed out. */
  workspaces: PhoneWorkspace[] | undefined;
  active: PhoneWorkspace | undefined;
  select: (id: Id<"workspaces">) => void;
} | null>(null);

/** The one workspace every tab is scoped to. */
export function ActiveWorkspaceProvider({ children }: { children: ReactNode }) {
  const { workspaceKey } = sessionKeys();
  const { isAuthenticated } = useConvexAuth();
  const workspaces = useQuery(api.workspaces.listForPhone, isAuthenticated ? {} : "skip");
  const [storedId, setStoredId] = useState(() => SecureStore.getItem(workspaceKey));
  // Re-read the phone's choice at each sign-in: signOut() clears it for the next person.
  const [wasAuthenticated, setWasAuthenticated] = useState(isAuthenticated);
  if (wasAuthenticated !== isAuthenticated) {
    setWasAuthenticated(isAuthenticated);
    if (isAuthenticated) setStoredId(SecureStore.getItem(workspaceKey));
  }
  const select = (id: Id<"workspaces">) => setStoredId(id);
  const active = workspaces && chooseWorkspace(workspaces, storedId);
  // Remember a fallback too, so a workspace that comes back later doesn't take over the phone.
  if (active && active._id !== storedId) setStoredId(active._id);
  useEffect(() => {
    if (storedId) SecureStore.setItem(workspaceKey, storedId);
  }, [storedId, workspaceKey]);
  return <ActiveWorkspaceContext value={{ workspaces, active, select }}>{children}</ActiveWorkspaceContext>;
}

export function useActiveWorkspace() {
  const context = use(ActiveWorkspaceContext);
  if (!context) throw new Error("useActiveWorkspace needs an ActiveWorkspaceProvider");
  return context;
}
