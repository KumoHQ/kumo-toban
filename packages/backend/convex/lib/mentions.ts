/**
 * @mentions in comment HTML. Shared by the web mutations (comments.ts) and the
 * MCP (api/internal.ts).
 */

import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * Extract mentioned user IDs from Tiptap HTML.
 * Mention nodes are rendered as: <span data-type="mention" data-id="userId">
 */
export function extractMentionedUserIds(html: string): string[] {
  const regex = /data-type="mention"\s+data-id="([^"]+)"/g;
  const ids: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    if (match[1] && !ids.includes(match[1])) {
      ids.push(match[1]);
    }
  }
  return ids;
}

/**
 * Keep what an issue says about its comments in step: how many there are, and
 * who the newest one tags, the people the issue is waiting on. Only the newest
 * counts for that, so a reply without a tag clears it. Call after every
 * comment insert, edit and delete.
 */
export async function syncCommentFields(ctx: MutationCtx, issueId: Id<"issues">) {
  const issue = await ctx.db.get(issueId);
  if (!issue) return;
  const comments = await ctx.db
    .query("comments")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .collect();
  const ids = extractMentionedUserIds(comments[comments.length - 1]?.body ?? "")
    .map((id) => ctx.db.normalizeId("users", id))
    .filter((id): id is Id<"users"> => id !== null);
  // Patching re-runs every issue list subscribed to this issue, so skip no-ops.
  if (comments.length === (issue.commentCount ?? 0) && ids.join() === (issue.lastCommentMentionIds ?? []).join()) return;
  await ctx.db.patch(issueId, { commentCount: comments.length, lastCommentMentionIds: ids });
}
