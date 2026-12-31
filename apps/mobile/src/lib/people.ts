import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { peopleById } from "@kumo-toban/backend/convex/lib/crew";
import { useQuery } from "convex/react";

/** The workspace's members by user id: who the ids on issue rows are. */
export function usePeople(workspaceId: Id<"workspaces"> | undefined) {
  return peopleById(useQuery(api.members.list, workspaceId ? { workspaceId } : "skip"));
}
