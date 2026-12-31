import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/** Runs after someone comments on an issue. Not after they edit the comment. */
export async function onNewComment(
  _ctx: MutationCtx,
  _comment: { issueId: Id<"issues">; workspaceId: Id<"workspaces">; authorId: Id<"users">; body: string },
): Promise<void> {}
