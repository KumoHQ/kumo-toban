import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

const PARTS = [
  "activities", "attachments", "checklists", "comments", "issueLabels", "issueRelations", "issueSubscriptions", "notifications", "testRuns",
] as const;

/** Deletes an issue with everything on it, its test runs and files included. Its sub-issues stay, without a parent. */
export async function deleteIssueRows(ctx: MutationCtx, issueId: Id<"issues">) {
  const subIssues = await ctx.db.query("issues").withIndex("by_parent", (q) => q.eq("parentIssueId", issueId)).collect();
  for (const subIssue of subIssues) await ctx.db.patch(subIssue._id, { parentIssueId: undefined });

  const files: (Id<"_storage"> | undefined)[] = [];
  const attachments = await ctx.db.query("attachments").withIndex("by_issue", (q) => q.eq("issueId", issueId)).collect();
  for (const attachment of attachments) files.push(attachment.storageId);
  const runs = await ctx.db.query("testRuns").withIndex("by_issue", (q) => q.eq("issueId", issueId)).collect();
  for (const run of runs) {
    files.push(run.recordingStorageId);
    const steps = await ctx.db.query("testRunSteps").withIndex("by_test_run", (q) => q.eq("testRunId", run._id)).collect();
    for (const { _id, screenshotStorageId, visualDiff } of steps) {
      files.push(screenshotStorageId, visualDiff?.diffImageStorageId, visualDiff?.referenceImageStorageId);
      await ctx.db.delete(_id);
    }
  }
  for (const file of files) if (file) await ctx.storage.delete(file);

  const relationsTo = await ctx.db.query("issueRelations").withIndex("by_related", (q) => q.eq("relatedIssueId", issueId)).collect();
  for (const relation of relationsTo) await ctx.db.delete(relation._id);
  for (const table of PARTS) {
    const rows = await ctx.db.query(table as "comments").withIndex("by_issue", (q) => q.eq("issueId", issueId)).collect();
    for (const row of rows) await ctx.db.delete(row._id);
  }
  await ctx.db.delete(issueId);
}
