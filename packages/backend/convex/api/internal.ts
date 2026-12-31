/**
 * Internal queries and mutations for the REST API.
 *
 * These bypass the session-based auth check (since HTTP actions use
 * API key authentication instead) and accept explicit workspaceId
 * parameters for authorization. They also take the user the call is made for:
 * private Teams and Projects, and roles, count for that user as in the app,
 * and what they can't see answers like what isn't there.
 *
 * IMPORTANT: These are internal functions and should ONLY be called from
 * HTTP action handlers after API key authentication has been verified.
 */

import { ConvexError, v } from "convex/values";
import { allocateIdentifier } from "../lib/identifier";
import { internalQuery, internalMutation, type QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { resolveAvatarUrl, workspaceRoleFor } from "../lib/auth";
import {
  logActivity, logFieldChange, ensureSubscription, notifyAssigned, notifyComment, notifyUpdated, deleteCommentNotifications,
  deleteIssueNotifications,
} from "../activities";
import { isClaimToken } from "../lib/chatThread";
import { shapeAttachment, shapeLinkedIssue } from "../lib/issueContext";
import { assertInWorkspace } from "../lib/issuePointers";
import { ensureHtml, storedHtml } from "../lib/markdown";
import { commentBodyOrThrow } from "../lib/sanitizeHtml";
import { onNewComment } from "../extensions/comments";
import { syncCommentFields } from "../lib/mentions";
import { mentionSpanHtml } from "../lib/commentMedia";
import { assertIssueVisibleTo, onlyVisible, sightOf } from "../lib/visibility";
import { deleteMilestone, insertMilestone, milestoneMismatch, patchMilestone } from "../lib/milestones";

// ─── Issues ─────────────────────────────────────────────────────────────────

/** An issue `userId` can see, or null. */
async function issueFor(ctx: QueryCtx, issueId: Id<"issues">, userId: Id<"users">): Promise<Doc<"issues"> | null> {
  const issue = await ctx.db.get(issueId);
  if (!issue) return null;
  const sight = await sightOf(ctx, userId, issue.workspaceId);
  if (!(await sight.issue(issue))) return null;
  return (await withoutHiddenParents(ctx, sight, [issue]))[0]!;
}

/** `issues` without the ID of a parent `sight` hides. */
async function withoutHiddenParents(
  ctx: QueryCtx,
  sight: Awaited<ReturnType<typeof sightOf>>,
  issues: Doc<"issues">[],
): Promise<Doc<"issues">[]> {
  const parentIds = [...new Set(issues.flatMap((issue) => issue.parentIssueId ?? []))];
  const parents = (await Promise.all(parentIds.map((id) => ctx.db.get(id)))).filter((parent) => parent !== null);
  const shown = new Set((await onlyVisible(parents, sight.issue)).map((parent) => parent._id));
  return issues.map((issue) =>
    issue.parentIssueId && !shown.has(issue.parentIssueId) ? { ...issue, parentIssueId: undefined } : issue,
  );
}

/** With assertInWorkspace: an issue points only at what the person setting it can see. */
async function assertPointersVisible(
  ctx: QueryCtx,
  sight: Awaited<ReturnType<typeof sightOf>>,
  to: { projectId?: Id<"projects"> | null; milestoneId?: Id<"milestones"> | null; parentIssueId?: Id<"issues"> | null },
): Promise<void> {
  const milestone = to.milestoneId && (await ctx.db.get(to.milestoneId));
  for (const [kind, id] of [["Project", to.projectId], ["Milestone", milestone && milestone.projectId]] as const) {
    const project = id && (await ctx.db.get(id));
    if (project && !(await sight.project(project))) throw new ConvexError(`${kind} not found in this workspace`);
  }
  const parent = to.parentIssueId && (await ctx.db.get(to.parentIssueId));
  if (parent && !(await sight.issue(parent))) throw new ConvexError("Parent issue not found in this workspace");
}

/**
 * List issues for a workspace with optional filters.
 * Internal only -- called from REST API after API key auth.
 */
export const listIssues = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    teamId: v.optional(v.id("teams")),
    projectId: v.optional(v.id("projects")),
    status: v.optional(v.string()),
    priority: v.optional(v.string()),
    assigneeId: v.optional(v.id("users")),
    cycleId: v.optional(v.id("cycles")),
    // Matches an issue when the user holds ANY of its roles (product lead,
    // designer, developer, QA) or the legacy single-assignee field.
    assignedUserId: v.optional(v.id("users")),
    // Issues whose newest comment tags this user (lastCommentMentionIds).
    mentionedUserId: v.optional(v.id("users")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    let issues: Doc<"issues">[];

    if (args.teamId && args.status) {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_team_status", (q) =>
          q.eq("teamId", args.teamId!).eq("status", args.status!),
        )
        .collect();
    } else if (args.teamId) {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_team", (q) => q.eq("teamId", args.teamId!))
        .collect();
    } else if (args.projectId) {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_project", (q) => q.eq("projectId", args.projectId!))
        .collect();
    } else if (args.assigneeId) {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_assignee", (q) => q.eq("assigneeId", args.assigneeId!))
        .collect();
    } else {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_workspace", (q) =>
          q.eq("workspaceId", args.workspaceId),
        )
        .collect();
    }

    // Apply remaining in-memory filters
    let filtered = issues.filter(
      (issue) => issue.workspaceId === args.workspaceId,
    );

    if (args.priority) {
      filtered = filtered.filter((i) => i.priority === args.priority);
    }

    if (args.cycleId) {
      filtered = filtered.filter((i) => i.cycleId === args.cycleId);
    }

    if (args.assignedUserId) {
      const uid = args.assignedUserId;
      filtered = filtered.filter(
        (i) =>
          i.productLeadId === uid ||
          i.designerId === uid ||
          i.developerId === uid ||
          i.qaId === uid ||
          i.assigneeId === uid,
      );
    }

    if (args.mentionedUserId) {
      const uid = args.mentionedUserId;
      filtered = filtered.filter((i) => (i.lastCommentMentionIds ?? []).includes(uid));
    }

    const sight = await sightOf(ctx, args.userId, args.workspaceId);
    filtered = await onlyVisible(filtered, sight.issue);

    // Sort by sortOrder ascending
    filtered.sort((a, b) => a.sortOrder - b.sortOrder);

    if (args.limit !== undefined && args.limit > 0) {
      filtered = filtered.slice(0, args.limit);
    }
    filtered = await withoutHiddenParents(ctx, sight, filtered);

    // Join with team for identifier
    const teamCache = new Map<string, Doc<"teams"> | null>();

    const issuesWithIdentifiers = await Promise.all(
      filtered.map(async (issue) => {
        let team = teamCache.get(issue.teamId);
        if (team === undefined) {
          team = await ctx.db.get(issue.teamId);
          teamCache.set(issue.teamId, team);
        }

        return {
          ...issue,
          identifier: issue.identifier,
        };
      }),
    );

    return issuesWithIdentifiers;
  },
});

/**
 * Get a single issue by ID.
 * Internal only -- called from REST API after API key auth.
 */
export const getIssueById = internalQuery({
  args: { issueId: v.id("issues"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const issue = await issueFor(ctx, args.issueId, args.userId);
    if (!issue) return null;

    // Team for identifier
    const identifier = issue.identifier;

    // Labels via join table
    const issueLabelRows = await ctx.db
      .query("issueLabels")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    const labels = (
      await Promise.all(issueLabelRows.map((il) => ctx.db.get(il.labelId)))
    ).filter(Boolean);

    // Sub-issue count
    const subIssues = await onlyVisible(
      await ctx.db
        .query("issues")
        .withIndex("by_parent", (q) => q.eq("parentIssueId", args.issueId))
        .collect(),
      (await sightOf(ctx, args.userId, issue.workspaceId)).issue,
    );

    // Assignee user info
    const assignee = issue.assigneeId
      ? await ctx.db.get(issue.assigneeId)
      : null;

    // Creator user info
    const creator = await ctx.db.get(issue.creatorId);

    return {
      ...issue,
      identifier,
      labels,
      subIssueCount: subIssues.length,
      assignee: assignee
        ? {
            _id: assignee._id,
            name: assignee.name,
            email: assignee.email,
            avatarUrl: await resolveAvatarUrl(ctx, assignee),
          }
        : null,
      creator: creator
        ? {
            _id: creator._id,
            name: creator.name,
            email: creator.email,
            avatarUrl: await resolveAvatarUrl(ctx, creator),
          }
        : null,
    };
  },
});

/**
 * Get an issue with full agent context: fields, comments, attachments (signed),
 * checklists, labels, and linked issues.
 * Internal only -- called from MCP after API key auth.
 */
export const getIssueContext = internalQuery({
  args: { issueId: v.id("issues"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const issue = await issueFor(ctx, args.issueId, args.userId);
    if (!issue) return null;

    const identifier = issue.identifier;

    // Labels via join table
    const issueLabelRows = await ctx.db
      .query("issueLabels")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const labelDocs = (
      await Promise.all(issueLabelRows.map((il) => ctx.db.get(il.labelId)))
    ).filter(Boolean);
    const labels = labelDocs.map((l) => ({ _id: l!._id, name: l!.name, color: l!.color }));

    // Comments, oldest first
    const commentRows = await ctx.db
      .query("comments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    commentRows.sort((a, b) => a._creationTime - b._creationTime);
    const comments = await Promise.all(
      commentRows.map(async (c) => {
        const author = await ctx.db.get(c.authorId);
        return {
          _id: c._id,
          body: c.body,
          createdAt: c._creationTime,
          updatedAt: c.updatedAt,
          parentCommentId: c.parentCommentId,
          author: author
            ? { _id: author._id, name: author.name, email: author.email, avatarUrl: await resolveAvatarUrl(ctx, author) }
            : null,
        };
      }),
    );

    // Attachments with signed URLs
    const attachmentRows = await ctx.db
      .query("attachments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const attachments = await Promise.all(
      attachmentRows.map(async (a) =>
        shapeAttachment(
          { _id: a._id, type: a.type, name: a.name, storageId: a.storageId, url: a.url, mimeType: a.mimeType, size: a.size },
          a.storageId ? await ctx.storage.getUrl(a.storageId) : null,
        ),
      ),
    );

    // Checklists
    const checklistRows = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const checklists = checklistRows.map((c) => ({ _id: c._id, name: c.name, items: c.items }));

    // Linked issues
    const relationRows = await ctx.db
      .query("issueRelations")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const linkedIssues = (
      await Promise.all(
        relationRows.map(async (r) => {
          const ri = await issueFor(ctx, r.relatedIssueId, args.userId);
          if (!ri) return null;
          return shapeLinkedIssue(
            { type: r.type },
            { _id: ri._id, identifier: ri.identifier, title: ri.title, status: ri.status },
          );
        }),
      )
    ).filter(Boolean);

    return { issue: { ...issue, identifier }, comments, attachments, checklists, labels, linkedIssues };
  },
});

/** Issue types the schema accepts. Validated here so a bad value from an agent
 * fails with a readable message rather than a raw schema violation. */
const ISSUE_TYPES = ["story", "bug", "enhancement", "task"] as const;
type IssueType = (typeof ISSUE_TYPES)[number];

function parseIssueType(value: string | undefined): IssueType | undefined {
  if (value === undefined) return undefined;
  if (!(ISSUE_TYPES as readonly string[]).includes(value)) {
    throw new Error(
      `Invalid type "${value}". Expected one of: ${ISSUE_TYPES.join(", ")}`,
    );
  }
  return value as IssueType;
}

/**
 * Resolve an issue ID from an identifier like "ACME-142" or the legacy "QA-8".
 * Returns the Convex issue _id, or null if not found.
 */
export const resolveIssueByIdentifier = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    identifier: v.string(),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db
      .query("issues")
      .withIndex("by_workspace_identifier", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("identifier", args.identifier.toUpperCase()),
      )
      .unique();
    return issue && (await issueFor(ctx, issue._id, args.userId)) ? issue._id : null;
  },
});

/**
 * Create an issue via the REST API.
 * Internal only -- called from REST API after API key auth.
 *
 * Requires a creatorId since there's no auth session.
 * Uses the API key's workspace owner as the default creator.
 */
export const createIssue = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    teamId: v.id("teams"),
    title: v.string(),
    description: v.optional(v.string()),
    priority: v.optional(v.string()),
    type: v.optional(v.string()),
    // assigneeId is the deprecated single-assignee field. The roles below are
    // what the UI actually shows, so agents need them to assign anyone.
    assigneeId: v.optional(v.id("users")),
    productLeadId: v.optional(v.id("users")),
    designerId: v.optional(v.id("users")),
    developerId: v.optional(v.id("users")),
    qaId: v.optional(v.id("users")),
    projectId: v.optional(v.id("projects")),
    milestoneId: v.optional(v.id("milestones")),
    parentIssueId: v.optional(v.id("issues")),
    cycleId: v.optional(v.id("cycles")),
    // Initial status; must be one of the team's workflow states. Defaults to
    // the team's default state.
    status: v.optional(v.string()),
    startDate: v.optional(v.number()),
    dueDate: v.optional(v.number()),
    estimate: v.optional(v.number()),
    labelIds: v.optional(v.array(v.id("labels"))),
    creatorId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const sight = await sightOf(ctx, args.creatorId, args.workspaceId);
    sight.requireRole("member");

    // Verify team belongs to workspace
    const team = await ctx.db.get(args.teamId);
    if (!team || team.workspaceId !== args.workspaceId || !(await sight.team(team))) {
      throw new Error("Team not found in this workspace");
    }

    await assertInWorkspace(ctx, args.workspaceId, args);
    await assertPointersVisible(ctx, sight, args);

    if (args.milestoneId) {
      const problem = milestoneMismatch({ workspaceId: args.workspaceId, projectId: args.projectId }, await ctx.db.get(args.milestoneId));
      if (problem) throw new Error(problem);
    }

    // Numbered per workspace, not per team, so the identifier survives a move
    const { identifier, number: newNumber } = await allocateIdentifier(
      ctx,
      args.workspaceId,
    );

    const states = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    let statusName: string;
    if (args.status !== undefined) {
      const match = states.find((s) => s.name === args.status);
      if (!match) {
        const valid = states.map((s) => s.name).join(", ");
        throw new Error(
          `Status "${args.status}" is not a workflow state of this team. Valid states: ${valid}`,
        );
      }
      statusName = match.name;
    } else {
      const defaultState = states.find((s) => s.isDefault);
      statusName = defaultState ? defaultState.name : "Backlog";
    }

    // Calculate sortOrder
    const lastIssue = await ctx.db
      .query("issues")
      .withIndex("by_team_status", (q) =>
        q.eq("teamId", args.teamId).eq("status", statusName),
      )
      .order("desc")
      .first();

    const sortOrder = lastIssue ? lastIssue.sortOrder + 1000 : 1000;

    // Insert the issue
    const issueId = await ctx.db.insert("issues", {
      workspaceId: args.workspaceId,
      teamId: args.teamId,
      number: newNumber,
      identifier,
      title: args.title,
      description: args.description && storedHtml(args.description),
      status: statusName,
      priority: (args.priority as "urgent" | "high" | "medium" | "low" | "none") ?? "none",
      type: parseIssueType(args.type) ?? "story",
      assigneeId: args.assigneeId,
      productLeadId: args.productLeadId,
      designerId: args.designerId,
      developerId: args.developerId,
      qaId: args.qaId,
      projectId: args.projectId,
      milestoneId: args.milestoneId,
      parentIssueId: args.parentIssueId,
      cycleId: args.cycleId,
      startDate: args.startDate,
      dueDate: args.dueDate,
      estimate: args.estimate,
      sortOrder,
      creatorId: args.creatorId,
      updatedAt: Date.now(),
    });

    // Insert issue-label associations
    if (args.labelIds && args.labelIds.length > 0) {
      await Promise.all(
        args.labelIds.map((labelId) =>
          ctx.db.insert("issueLabels", {
            issueId,
            labelId,
            workspaceId: args.workspaceId,
          }),
        ),
      );
    }

    // Same activity trail, followers and notifications as UI creation, so
    // agent/API-created issues show "created this issue" and assignees hear of it.
    await logActivity(ctx, issueId, args.workspaceId, args.creatorId, "created");
    await ensureSubscription(ctx, issueId, args.creatorId);
    // assigneeId included: it is still the REST API's only way to assign.
    await notifyAssigned(ctx, issueId, args.workspaceId, args.creatorId, args);

    return { issueId, identifier };
  },
});

/**
 * Update an issue via the REST API.
 * Internal only -- called from REST API after API key auth.
 */
export const updateIssue = internalMutation({
  args: {
    issueId: v.id("issues"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    status: v.optional(v.string()),
    priority: v.optional(v.string()),
    type: v.optional(v.string()),
    // Nullable references/values: omit = unchanged, null = clear the field.
    assigneeId: v.optional(v.union(v.null(), v.id("users"))),
    productLeadId: v.optional(v.union(v.null(), v.id("users"))),
    designerId: v.optional(v.union(v.null(), v.id("users"))),
    developerId: v.optional(v.union(v.null(), v.id("users"))),
    qaId: v.optional(v.union(v.null(), v.id("users"))),
    projectId: v.optional(v.union(v.null(), v.id("projects"))),
    milestoneId: v.optional(v.union(v.null(), v.id("milestones"))),
    cycleId: v.optional(v.union(v.null(), v.id("cycles"))),
    parentIssueId: v.optional(v.union(v.null(), v.id("issues"))),
    startDate: v.optional(v.union(v.null(), v.number())),
    dueDate: v.optional(v.union(v.null(), v.number())),
    estimate: v.optional(v.union(v.null(), v.number())),
    agentThreadId: v.optional(v.union(v.null(), v.string())),
    // Replace-set: when provided, the issue's labels become exactly this set.
    // Pass [] to clear all labels. Omit to leave labels unchanged.
    labelIds: v.optional(v.array(v.id("labels"))),
    // Who made the change: field changes are logged to the issue's activity
    // history exactly like UI edits.
    actorId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new Error("Issue not found");
    }
    const sight = await assertIssueVisibleTo(ctx, issue, args.actorId);
    await assertInWorkspace(ctx, issue.workspaceId, args);
    await assertPointersVisible(ctx, sight, args);

    const updates: Record<string, unknown> = {};

    // Convex patch semantics: a key set to `undefined` removes the field, so
    // arg null maps to undefined here to clear.
    const clearable = <T>(val: T | null | undefined): T | undefined =>
      val === null ? undefined : val;

    if (args.title !== undefined) updates.title = args.title;
    if (args.description !== undefined)
      updates.description = args.description && storedHtml(args.description);
    if (args.status !== undefined) {
      // A status is only meaningful within the issue's team — without this
      // check agents invent phantom stages that no board column shows.
      const states = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", issue.teamId))
        .collect();
      const match = states.find((s) => s.name === args.status);
      if (!match) {
        const team = await ctx.db.get(issue.teamId);
        const valid = states.map((s) => s.name).join(", ");
        throw new Error(
          `Status "${args.status}" is not a workflow state of ${team ? `team "${team.name}"` : "this issue's team"}. Valid states: ${valid}`,
        );
      }
      updates.status = match.name;
    }
    if (args.priority !== undefined) {
      const allowed = ["urgent", "high", "medium", "low", "none"];
      if (!allowed.includes(args.priority)) {
        throw new Error(
          `Priority "${args.priority}" is invalid. Valid priorities: ${allowed.join(", ")}`,
        );
      }
      updates.priority = args.priority;
    }
    if (args.type !== undefined) updates.type = parseIssueType(args.type);
    if (args.assigneeId !== undefined) updates.assigneeId = clearable(args.assigneeId);
    if (args.productLeadId !== undefined) updates.productLeadId = clearable(args.productLeadId);
    if (args.designerId !== undefined) updates.designerId = clearable(args.designerId);
    if (args.developerId !== undefined) updates.developerId = clearable(args.developerId);
    if (args.qaId !== undefined) updates.qaId = clearable(args.qaId);
    if (args.projectId !== undefined) updates.projectId = clearable(args.projectId);
    if (args.milestoneId !== undefined) updates.milestoneId = clearable(args.milestoneId);
    // A milestone belongs to one project: one given here must be in the issue's
    // (possibly new) project, and an issue leaving its project leaves its milestone.
    const projectAfter = args.projectId !== undefined ? clearable(args.projectId) : issue.projectId;
    if (args.milestoneId) {
      const problem = milestoneMismatch({ workspaceId: issue.workspaceId, projectId: projectAfter }, await ctx.db.get(args.milestoneId));
      if (problem) throw new Error(problem);
    } else if (args.milestoneId === undefined && issue.milestoneId && projectAfter !== issue.projectId) {
      updates.milestoneId = undefined;
    }
    if (args.cycleId !== undefined) updates.cycleId = clearable(args.cycleId);
    if (args.parentIssueId !== undefined) {
      if (args.parentIssueId === null) {
        updates.parentIssueId = undefined;
      } else {
        if (args.parentIssueId === args.issueId) {
          throw new Error("An issue cannot be its own parent");
        }
        updates.parentIssueId = args.parentIssueId;
      }
    }
    if (args.startDate !== undefined) updates.startDate = clearable(args.startDate);
    if (args.dueDate !== undefined) updates.dueDate = clearable(args.dueDate);
    if (args.estimate !== undefined) updates.estimate = clearable(args.estimate);
    if (args.agentThreadId !== undefined) {
      if (args.agentThreadId !== null && !isClaimToken(args.agentThreadId)) {
        throw new Error('agent_thread_id has to be a claim token with a colon in it, like "agent:<issue id>"');
      }
      updates.agentThreadId = clearable(args.agentThreadId);
    }

    // Replace-set labels when provided.
    if (args.labelIds !== undefined) {
      const labelIds = [...new Set(args.labelIds)];

      const existing = await ctx.db
        .query("issueLabels")
        .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
        .collect();
      await Promise.all(existing.map((il) => ctx.db.delete(il._id)));

      await Promise.all(
        labelIds.map((labelId) =>
          ctx.db.insert("issueLabels", {
            issueId: args.issueId,
            labelId,
            workspaceId: issue.workspaceId,
          }),
        ),
      );
      // Bump updatedAt even when labels were the only change.
      updates.updatedAt = Date.now();
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt ??= Date.now();
      await ctx.db.patch(args.issueId, updates);

      // Mirror the UI's activity trail (issues.ts update) so agent/API edits
      // appear in the issue history. `issue` still holds the pre-patch values.
      const actor = args.actorId;
      const log = (field: string, oldV?: string | null, newV?: string | null) =>
        logFieldChange(ctx, args.issueId, issue.workspaceId, actor, field, oldV ?? undefined, newV ?? undefined);
      if (args.title !== undefined) await log("title", issue.title, args.title);
      if (args.description !== undefined) await log("description", issue.description, String(updates.description ?? ""));
      if (updates.status !== undefined) await log("status", issue.status, updates.status as string);
      if (updates.priority !== undefined) await log("priority", issue.priority, updates.priority as string);
      if (args.type !== undefined) await log("type", issue.type ?? "story", String(updates.type));
      const roleLabels = {
        assigneeId: "assignee",
        productLeadId: "product lead",
        designerId: "designer",
        developerId: "developer",
        qaId: "QA",
      } as const;
      const newHolders: Partial<Record<keyof typeof roleLabels, Id<"users">>> = {};
      const formerHolders: Id<"users">[] = []; // losing a Role doesn't notify
      for (const field of Object.keys(roleLabels) as (keyof typeof roleLabels)[]) {
        if (args[field] !== undefined) {
          const oldId = issue[field];
          const newId = clearable(args[field]);
          if (oldId !== newId) {
            const oldName = oldId ? (await ctx.db.get(oldId))?.name : undefined;
            const newName = newId ? (await ctx.db.get(newId))?.name : undefined;
            await log(roleLabels[field], oldName, newName);
            newHolders[field] = newId;
            if (oldId) formerHolders.push(oldId);
          }
        }
      }
      if (args.projectId !== undefined && issue.projectId !== clearable(args.projectId)) {
        const newId = clearable(args.projectId);
        const oldName = issue.projectId ? (await ctx.db.get(issue.projectId))?.name : undefined;
        const newName = newId ? (await ctx.db.get(newId))?.name : undefined;
        await log("projectId", oldName, newName);
      }
      if (args.milestoneId !== undefined && issue.milestoneId !== clearable(args.milestoneId)) {
        const newId = clearable(args.milestoneId);
        const oldName = issue.milestoneId ? (await ctx.db.get(issue.milestoneId))?.name : undefined;
        const newName = newId ? (await ctx.db.get(newId))?.name : undefined;
        await log("milestoneId", oldName, newName);
      }
      if (args.dueDate !== undefined && (issue.dueDate ?? undefined) !== clearable(args.dueDate)) {
        const newDue = clearable(args.dueDate);
        await log(
          "dueDate",
          issue.dueDate !== undefined ? String(issue.dueDate) : undefined,
          newDue !== undefined ? String(newDue) : undefined,
        );
      }
      if (args.startDate !== undefined && (issue.startDate ?? undefined) !== clearable(args.startDate)) {
        const newStart = clearable(args.startDate);
        await log(
          "startDate",
          issue.startDate !== undefined ? String(issue.startDate) : undefined,
          newStart !== undefined ? String(newStart) : undefined,
        );
      }

      // Notify like the UI: new role holders get "assigned", other followers
      // "updated", for fields whose value actually changed.
      const assigned = await notifyAssigned(ctx, args.issueId, issue.workspaceId, actor, newHolders);
      const changed = Object.keys(updates).filter(
        (k) => updates[k] !== (issue as Record<string, unknown>)[k],
      );
      if (args.labelIds !== undefined) changed.push("labels");
      await notifyUpdated(ctx, issue, { ...issue, ...updates }, actor, changed, [...assigned, ...formerHolders]);
    }

    return args.issueId;
  },
});

/**
 * Delete an issue via the REST API.
 * Internal only -- called from REST API after API key auth.
 */
export const deleteIssue = internalMutation({
  args: { issueId: v.id("issues"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new Error("Issue not found");
    }
    await assertIssueVisibleTo(ctx, issue, args.userId);

    // Cascade: issueLabels
    const issueLabels = await ctx.db
      .query("issueLabels")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    await Promise.all(issueLabels.map((il) => ctx.db.delete(il._id)));

    // Cascade: issueRelations
    const relationsFrom = await ctx.db
      .query("issueRelations")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const relationsTo = await ctx.db
      .query("issueRelations")
      .withIndex("by_related", (q) => q.eq("relatedIssueId", args.issueId))
      .collect();
    await Promise.all(
      [...relationsFrom, ...relationsTo].map((r) => ctx.db.delete(r._id)),
    );

    // Cascade: comments
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    await Promise.all(comments.map((c) => ctx.db.delete(c._id)));

    // Cascade: activities
    const activities = await ctx.db
      .query("activities")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    await Promise.all(activities.map((a) => ctx.db.delete(a._id)));

    // Cascade: issueSubscriptions
    const subscriptions = await ctx.db
      .query("issueSubscriptions")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    await Promise.all(subscriptions.map((s) => ctx.db.delete(s._id)));

    await deleteIssueNotifications(ctx, args.issueId);

    // Delete the issue
    await ctx.db.delete(args.issueId);

    return null;
  },
});

// ─── Projects ───────────────────────────────────────────────────────────────

/**
 * List projects for a workspace.
 * Internal only -- called from REST API after API key auth.
 */
export const listProjects = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const sight = await sightOf(ctx, args.userId, args.workspaceId);
    const allProjects = await ctx.db
      .query("projects")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Archived projects are hidden from listings
    const projects = await onlyVisible(allProjects.filter((p) => !p.isArchived), sight.project);

    const projectsWithProgress = await Promise.all(
      projects.map(async (project) => {
        const issues = await onlyVisible(
          await ctx.db
            .query("issues")
            .withIndex("by_project", (q) => q.eq("projectId", project._id))
            .collect(),
          sight.issue,
        );

        // Check completed workflow states
        let completedCount = 0;
        for (const issue of issues) {
          const states = await ctx.db
            .query("workflowStates")
            .withIndex("by_team", (q) => q.eq("teamId", issue.teamId))
            .collect();
          const matchingState = states.find((s) => s.name === issue.status);
          if (matchingState?.type === "completed") {
            completedCount++;
          }
        }

        const progress =
          issues.length > 0
            ? Math.round((completedCount / issues.length) * 100)
            : 0;

        const lead = project.leadId
          ? await ctx.db.get(project.leadId)
          : null;

        return {
          ...project,
          progress,
          issueCount: issues.length,
          completedIssueCount: completedCount,
          lead: lead
            ? {
                _id: lead._id,
                name: lead.name,
                email: lead.email,
                avatarUrl: await resolveAvatarUrl(ctx, lead),
              }
            : null,
        };
      }),
    );

    return projectsWithProgress;
  },
});

/**
 * Get a single project by ID.
 * Internal only -- called from REST API after API key auth.
 */
export const getProjectById = internalQuery({
  args: { projectId: v.id("projects"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) return null;
    const sight = await sightOf(ctx, args.userId, project.workspaceId);
    if (!(await sight.project(project))) return null;

    // Fetch milestones
    const milestones = await ctx.db
      .query("milestones")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();
    milestones.sort((a, b) => a.sortOrder - b.sortOrder);

    // Issue stats
    const issues = await onlyVisible(
      await ctx.db
        .query("issues")
        .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
        .collect(),
      sight.issue,
    );

    let completedCount = 0;
    let inProgressCount = 0;
    const perMilestone = new Map<string, { issueCount: number; completedCount: number }>();
    for (const issue of issues) {
      const states = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", issue.teamId))
        .collect();
      const matchingState = states.find((s) => s.name === issue.status);
      if (matchingState?.type === "completed") completedCount++;
      else if (matchingState?.type === "started") inProgressCount++;
      if (issue.milestoneId) {
        const m = perMilestone.get(issue.milestoneId) ?? { issueCount: 0, completedCount: 0 };
        m.issueCount++;
        if (matchingState?.type === "completed") m.completedCount++;
        perMilestone.set(issue.milestoneId, m);
      }
    }

    const lead = project.leadId ? await ctx.db.get(project.leadId) : null;

    return {
      ...project,
      milestones: milestones.map((m) => ({ ...m, ...(perMilestone.get(m._id) ?? { issueCount: 0, completedCount: 0 }) })),
      issueStats: {
        total: issues.length,
        completed: completedCount,
        inProgress: inProgressCount,
      },
      lead: lead
        ? {
            _id: lead._id,
            name: lead.name,
            email: lead.email,
            avatarUrl: await resolveAvatarUrl(ctx, lead),
          }
        : null,
    };
  },
});

/**
 * Create a project via the REST API. Admins only, as projects.create.
 * Internal only -- called from REST API after API key auth.
 */
export const createProject = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    name: v.string(),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    status: v.optional(v.string()),
    leadId: v.optional(v.id("users")),
    startDate: v.optional(v.number()),
    targetDate: v.optional(v.number()),
    isPrivate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    (await sightOf(ctx, args.userId, args.workspaceId)).requireRole("admin");

    const projectId = await ctx.db.insert("projects", {
      workspaceId: args.workspaceId,
      name: args.name,
      description: args.description,
      icon: args.icon,
      color: args.color,
      status: (args.status as "planned" | "in_progress" | "paused" | "completed" | "cancelled") ?? "planned",
      leadId: args.leadId,
      startDate: args.startDate,
      targetDate: args.targetDate,
      isPrivate: args.isPrivate ?? false,
      updatedAt: Date.now(),
    });

    return projectId;
  },
});

/**
 * Update a project via the REST API. Its lead and admins only, as projects.update.
 * Internal only -- called from REST API after API key auth.
 */
export const updateProject = internalMutation({
  args: {
    projectId: v.id("projects"),
    userId: v.id("users"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    status: v.optional(v.string()),
    leadId: v.optional(v.id("users")),
    startDate: v.optional(v.number()),
    targetDate: v.optional(v.number()),
    isPrivate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new Error("Project not found");
    }
    const sight = await sightOf(ctx, args.userId, project.workspaceId);
    if (!(await sight.project(project))) throw new ConvexError("Project not found");
    sight.requireRole("member");
    if (sight.role === "member" && project.leadId !== args.userId) {
      throw new ConvexError("Insufficient permissions: only the project lead, admins, or owners can update this project");
    }

    const updates: Record<string, unknown> = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.description !== undefined) updates.description = args.description;
    if (args.icon !== undefined) updates.icon = args.icon;
    if (args.color !== undefined) updates.color = args.color;
    if (args.status !== undefined) updates.status = args.status;
    if (args.leadId !== undefined) updates.leadId = args.leadId;
    if (args.startDate !== undefined) updates.startDate = args.startDate;
    if (args.targetDate !== undefined) updates.targetDate = args.targetDate;
    if (args.isPrivate !== undefined) updates.isPrivate = args.isPrivate;

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = Date.now();
      await ctx.db.patch(args.projectId, updates);
    }

    return args.projectId;
  },
});

// ─── Teams ──────────────────────────────────────────────────────────────────

/**
 * List teams for a workspace.
 * Internal only -- called from REST API after API key auth.
 */
export const listTeams = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const teams = await onlyVisible(
      await ctx.db
        .query("teams")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .collect(),
      (await sightOf(ctx, args.userId, args.workspaceId)).team,
    );

    const teamsWithCounts = await Promise.all(
      teams.map(async (team) => {
        const members = await ctx.db
          .query("teamMembers")
          .withIndex("by_team", (q) => q.eq("teamId", team._id))
          .collect();
        return {
          ...team,
          memberCount: members.length,
        };
      }),
    );

    return teamsWithCounts;
  },
});

/**
 * Get a single team by ID.
 * Internal only -- called from REST API after API key auth.
 */
export const getTeamById = internalQuery({
  args: { teamId: v.id("teams"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team || !(await (await sightOf(ctx, args.userId, team.workspaceId)).team(team))) return null;

    const teamMembers = await ctx.db
      .query("teamMembers")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    const members = await Promise.all(
      teamMembers.map(async (tm) => {
        const user = await ctx.db.get(tm.userId);
        return {
          _id: tm._id,
          userId: tm.userId,
          user: user
            ? {
                _id: user._id,
                name: user.name,
                email: user.email,
                avatarUrl: await resolveAvatarUrl(ctx, user),
              }
            : null,
        };
      }),
    );

    const workflowStates = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();
    workflowStates.sort((a, b) => a.position - b.position);

    return {
      ...team,
      members,
      workflowStates,
    };
  },
});

// ─── Labels ─────────────────────────────────────────────────────────────────

/**
 * List labels for a workspace.
 * Internal only -- called from REST API after API key auth.
 */
export const listLabels = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    teamId: v.optional(v.id("teams")),
  },
  handler: async (ctx, args) => {
    if (args.teamId) {
      const labels = await ctx.db
        .query("labels")
        .withIndex("by_team", (q) => q.eq("teamId", args.teamId!))
        .collect();
      // The team may be another workspace's.
      return labels.filter((label) => label.workspaceId === args.workspaceId);
    }

    return await ctx.db
      .query("labels")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
  },
});

/**
 * Create a label via the REST API.
 * Internal only -- called from REST API after API key auth.
 */
export const createLabel = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    name: v.string(),
    color: v.string(),
    teamId: v.optional(v.id("teams")),
  },
  handler: async (ctx, args) => {
    if (args.teamId) {
      const team = await ctx.db.get(args.teamId);
      const sight = await sightOf(ctx, args.userId, args.workspaceId);
      if (!team || team.workspaceId !== args.workspaceId || !(await sight.team(team))) {
        throw new Error("Team not found in this workspace");
      }
    }

    const labelId = await ctx.db.insert("labels", {
      workspaceId: args.workspaceId,
      name: args.name,
      color: args.color,
      teamId: args.teamId,
    });

    return labelId;
  },
});

/**
 * Update a label's name or color via the REST/MCP API.
 * Internal only -- called after API key auth. Verifies workspace ownership.
 */
export const updateLabel = internalMutation({
  args: {
    labelId: v.id("labels"),
    workspaceId: v.id("workspaces"),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const label = await ctx.db.get(args.labelId);
    if (!label || label.workspaceId !== args.workspaceId) {
      throw new Error("Label not found in this workspace");
    }

    const updates: Record<string, string> = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.color !== undefined) updates.color = args.color;

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.labelId, updates);
    }

    return args.labelId;
  },
});

/**
 * Delete a label and all its issue-label associations via the REST/MCP API.
 * Admins only, as labels.remove. Internal only -- called after API key auth.
 * Verifies workspace ownership.
 */
export const deleteLabel = internalMutation({
  args: {
    labelId: v.id("labels"),
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    (await sightOf(ctx, args.userId, args.workspaceId)).requireRole("admin");
    const label = await ctx.db.get(args.labelId);
    if (!label || label.workspaceId !== args.workspaceId) {
      throw new Error("Label not found in this workspace");
    }

    const issueLabels = await ctx.db
      .query("issueLabels")
      .withIndex("by_label", (q) => q.eq("labelId", args.labelId))
      .collect();
    await Promise.all(issueLabels.map((il) => ctx.db.delete(il._id)));

    await ctx.db.delete(args.labelId);

    return null;
  },
});

// ─── Members ────────────────────────────────────────────────────────────────

/**
 * List workspace members.
 * Internal only -- called from REST API after API key auth.
 */
export const listMembers = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const members = await Promise.all(
      memberships.map(async (membership) => {
        const user = await ctx.db.get(membership.userId);
        return {
          _id: membership._id,
          _creationTime: membership._creationTime,
          workspaceId: membership.workspaceId,
          userId: membership.userId,
          role: membership.role,
          user: user
            ? {
                _id: user._id,
                name: user.name,
                email: user.email,
                avatarUrl: await resolveAvatarUrl(ctx, user),
              }
            : null,
        };
      }),
    );

    return members;
  },
});

// ─── Cycles ──────────────────────────────────────────────────────────────────

/**
 * Add issues to a cycle.
 * Internal only -- called from REST API / MCP after API key auth.
 */
export const addIssuesToCycle = internalMutation({
  args: {
    cycleId: v.id("cycles"),
    issueIds: v.array(v.id("issues")),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const cycle = await ctx.db.get(args.cycleId);
    if (!cycle) {
      throw new Error("Cycle not found");
    }

    const sight = await sightOf(ctx, args.userId, cycle.workspaceId);
    sight.requireRole("member");
    let added = 0;
    const skipped: string[] = [];
    for (const issueId of args.issueIds) {
      const issue = await ctx.db.get(issueId);
      if (issue && issue.workspaceId === cycle.workspaceId && (await sight.issue(issue))) {
        await ctx.db.patch(issueId, { cycleId: args.cycleId });
        added++;
      } else {
        skipped.push(issueId);
      }
    }

    // Honest accounting: an issue that doesn't exist, lives in another
    // workspace or is hidden is reported, not silently counted as added.
    return { added, skipped };
  },
});

// ─── Milestones (MCP) ───────────────────────────────────────────────────────
// Internal only: the MCP checks the key's workspace access first.

export const getMilestoneById = internalQuery({
  args: { milestoneId: v.id("milestones"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const milestone = await ctx.db.get(args.milestoneId);
    const project = milestone && (await ctx.db.get(milestone.projectId));
    return project && (await (await sightOf(ctx, args.userId, project.workspaceId)).project(project)) ? milestone : null;
  },
});

export const createMilestone = internalMutation({
  args: { projectId: v.id("projects"), name: v.string(), targetDate: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    return await insertMilestone(ctx, project, args.name, args.targetDate);
  },
});

export const updateMilestone = internalMutation({
  args: {
    milestoneId: v.id("milestones"),
    name: v.optional(v.string()),
    targetDate: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const milestone = await ctx.db.get(args.milestoneId);
    if (!milestone) throw new Error("Milestone not found");
    await patchMilestone(ctx, milestone, { name: args.name, targetDate: args.targetDate });
    return args.milestoneId;
  },
});

export const removeMilestone = internalMutation({
  args: { milestoneId: v.id("milestones"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const milestone = await ctx.db.get(args.milestoneId);
    if (!milestone) throw new Error("Milestone not found");
    const unlinked = await deleteMilestone(ctx, milestone);
    const sight = await sightOf(ctx, args.userId, milestone.workspaceId);
    return { unlinkedIssues: (await onlyVisible(unlinked, sight.issue)).length };
  },
});

/**
 * List cycles in a workspace, optionally filtered by status.
 * Internal only -- called from MCP after API key auth.
 */
export const listCycles = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    status: v.optional(
      v.union(v.literal("draft"), v.literal("active"), v.literal("completed")),
    ),
  },
  handler: async (ctx, args) => {
    const cycles = args.status
      ? await ctx.db
          .query("cycles")
          .withIndex("by_workspace_status", (q) =>
            q.eq("workspaceId", args.workspaceId).eq("status", args.status!),
          )
          .collect()
      : await ctx.db
          .query("cycles")
          .withIndex("by_workspace", (q) =>
            q.eq("workspaceId", args.workspaceId),
          )
          .collect();

    return cycles
      .sort((a, b) => b.startDate - a.startDate)
      .map((c) => ({
        _id: c._id,
        name: c.name,
        status: c.status,
        startDate: c.startDate,
        endDate: c.endDate,
        completedAt: c.completedAt,
      }));
  },
});

/**
 * Point lookup for a cycle — used by the MCP executor to verify workspace
 * access before mutating.
 */
export const getCycleById = internalQuery({
  args: { cycleId: v.id("cycles") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.cycleId);
  },
});

/**
 * Move an issue to another team in the same workspace. Mirrors the UI's
 * issues.moveToTeam: the identifier is kept (renaming on move is what broke
 * pasted links and branch names), the status becomes the target team's
 * default unless a valid targetStatus is given, and the move is logged.
 * Internal only -- called from MCP after API key auth.
 */
export const moveIssueToTeam = internalMutation({
  args: {
    issueId: v.id("issues"),
    targetTeamId: v.id("teams"),
    targetStatus: v.optional(v.string()),
    actorId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new Error("Issue not found");
    }
    const sight = await assertIssueVisibleTo(ctx, issue, args.actorId);
    if (issue.teamId === args.targetTeamId) {
      throw new Error("Issue is already in this team");
    }

    const targetTeam = await ctx.db.get(args.targetTeamId);
    if (!targetTeam || targetTeam.workspaceId !== issue.workspaceId || !(await sight.team(targetTeam))) {
      throw new Error("Target team not found in this workspace");
    }

    const sourceTeam = await ctx.db.get(issue.teamId);

    const states = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.targetTeamId))
      .collect();

    let newStatus: string;
    if (args.targetStatus) {
      const match = states.find((s) => s.name === args.targetStatus);
      if (!match) {
        const valid = states.map((s) => s.name).join(", ");
        throw new Error(
          `Status "${args.targetStatus}" is not a workflow state of team "${targetTeam.name}". Valid states: ${valid}`,
        );
      }
      newStatus = match.name;
    } else {
      const defaultState = states.find((s) => s.isDefault);
      newStatus = defaultState ? defaultState.name : "Backlog";
    }

    const lastIssue = await ctx.db
      .query("issues")
      .withIndex("by_team_status", (q) =>
        q.eq("teamId", args.targetTeamId).eq("status", newStatus),
      )
      .order("desc")
      .first();
    const sortOrder = lastIssue ? lastIssue.sortOrder + 1000 : 1000;

    const placement = { teamId: args.targetTeamId, status: newStatus, sortOrder, updatedAt: Date.now() };
    await ctx.db.patch(args.issueId, placement);

    await ctx.db.insert("activities", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      actorId: args.actorId,
      type: "moved",
      oldValue: `${sourceTeam?.name ?? "Unknown team"} · ${issue.status}`,
      fromTeamId: issue.teamId,
      newValue: `${targetTeam.name} · ${newStatus}`,
    });
    // A Team move counts as a status change.
    await notifyUpdated(ctx, issue, { ...issue, ...placement }, args.actorId, ["team"]);

    return {
      issueId: args.issueId,
      identifier: issue.identifier,
      team: targetTeam.name,
      status: newStatus,
    };
  },
});

// ─── Attachments ─────────────────────────────────────────────────────────────

/**
 * Throws "Issue not found" unless `userId` can see the issue's private Team
 * and Project, so MCP checks before it fetches or stores any media.
 */
export const assertIssueVisible = internalQuery({
  args: { issueId: v.id("issues"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) throw new Error("Issue not found");
    await assertIssueVisibleTo(ctx, issue, args.userId);
    return null;
  },
});

/**
 * Record an attachment on an issue. For files the bytes are already in
 * storage (the MCP executor stores them first); for links only `url` is set.
 * Internal only -- called from MCP after API key auth.
 */
export const createAttachmentRecord = internalMutation({
  args: {
    issueId: v.id("issues"),
    type: v.union(
      v.literal("file"),
      v.literal("image"),
      v.literal("video"),
      v.literal("link"),
    ),
    name: v.string(),
    storageId: v.optional(v.id("_storage")),
    url: v.optional(v.string()),
    mimeType: v.optional(v.string()),
    size: v.optional(v.number()),
    createdBy: v.id("users"),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new Error("Issue not found");
    }
    await assertIssueVisibleTo(ctx, issue, args.createdBy);

    const attachmentId = await ctx.db.insert("attachments", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      type: args.type,
      name: args.name,
      storageId: args.storageId,
      url: args.url,
      mimeType: args.mimeType,
      size: args.size,
      createdBy: args.createdBy,
    });

    return attachmentId;
  },
});

/**
 * Point lookup for an attachment — used by the MCP executor to verify
 * workspace access before deleting.
 */
export const getAttachmentById = internalQuery({
  args: { attachmentId: v.id("attachments"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const attachment = await ctx.db.get(args.attachmentId);
    return attachment && (await issueFor(ctx, attachment.issueId, args.userId)) ? attachment : null;
  },
});

/**
 * Delete an attachment record and its stored bytes (when it is a file).
 * Internal only -- called from MCP after API key auth + workspace check.
 */
export const removeAttachment = internalMutation({
  args: { attachmentId: v.id("attachments") },
  handler: async (ctx, args) => {
    const attachment = await ctx.db.get(args.attachmentId);
    if (!attachment) {
      throw new Error("Attachment not found");
    }
    if (attachment.storageId) {
      await ctx.storage.delete(attachment.storageId);
    }
    await ctx.db.delete(args.attachmentId);
    return null;
  },
});

// ─── Comments ────────────────────────────────────────────────────────────────

/**
 * Add a comment to an issue.
 * Internal only -- called from REST API / MCP after API key auth.
 */
export const addComment = internalMutation({
  args: {
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    authorId: v.id("users"),
    body: v.string(),
    mentions: v.optional(v.array(v.id("users"))),
    // Pre-built Tiptap HTML for inline media (images/videos/file chips),
    // appended after the body. Built by the MCP executor from uploaded bytes.
    mediaHtml: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new Error("Issue not found");
    }
    // The private Team and Project rule, as comments.create applies it.
    await assertIssueVisibleTo(ctx, issue, args.authorId);

    // Build mention spans for explicitly-tagged users and prepend them to the body.
    let body = ensureHtml(args.body);
    if (args.mentions && args.mentions.length > 0) {
      const spans: string[] = [];
      for (const uid of args.mentions) {
        const u = await ctx.db.get(uid);
        spans.push(mentionSpanHtml(uid, u?.name ?? "user"));
      }
      body = `<p>${spans.join(" ")}</p>${body}`;
    }

    if (args.mediaHtml) {
      body = `${body}${args.mediaHtml}`;
    }
    // Sanitized once assembled: mediaHtml carries file names and MIME types
    // from MCP callers and upload links. Spans and media come back unchanged.
    body = commentBodyOrThrow(body);

    const commentId = await ctx.db.insert("comments", {
      issueId: args.issueId,
      workspaceId: args.workspaceId,
      authorId: args.authorId,
      body,
    });
    await syncCommentFields(ctx, args.issueId);

    await logActivity(ctx, args.issueId, args.workspaceId, args.authorId, "commented");

    // Mentioned members follow the issue and get a "mentioned" notification for this
    // very comment (agents rely on the person being pinged).
    await notifyComment(ctx, args.issueId, args.workspaceId, args.authorId, body, commentId);
    await ensureSubscription(ctx, args.issueId, args.authorId);

    await onNewComment(ctx, { issueId: args.issueId, workspaceId: args.workspaceId, authorId: args.authorId, body });

    return commentId;
  },
});

/** A comment by ID, so MCP can check the key may reach its workspace. */
export const getCommentById = internalQuery({
  args: { commentId: v.id("comments"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const comment = await ctx.db.get(args.commentId);
    return comment && (await issueFor(ctx, comment.issueId, args.userId)) ? comment : null;
  },
});

/**
 * Edit a comment's body. Only its author may (the API key owner); mirrors
 * comments.update. Internal only -- called from MCP after API key auth.
 */
export const updateComment = internalMutation({
  args: { commentId: v.id("comments"), userId: v.id("users"), body: v.string() },
  handler: async (ctx, args) => {
    const comment = await ctx.db.get(args.commentId);
    if (!comment) throw new Error("Comment not found");
    if (comment.authorId !== args.userId) throw new Error("You can only edit your own comments");
    await ctx.db.patch(args.commentId, { body: commentBodyOrThrow(ensureHtml(args.body)), updatedAt: Date.now() });
    await syncCommentFields(ctx, comment.issueId);
    return args.commentId;
  },
});

/**
 * Delete a comment and its notifications. Only its author may (the API key owner); the app also
 * lets admins delete anyone's. Internal only -- called from MCP after API key auth.
 */
export const deleteComment = internalMutation({
  args: { commentId: v.id("comments"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const comment = await ctx.db.get(args.commentId);
    if (!comment) throw new Error("Comment not found");
    if (comment.authorId !== args.userId) throw new Error("You can only delete your own comments");
    await ctx.db.delete(args.commentId);
    await deleteCommentNotifications(ctx, comment);
    await syncCommentFields(ctx, comment.issueId);
    return null;
  },
});

/**
 * List comments on an issue, oldest first, enriched with author info.
 * Internal only -- called from MCP after API key auth.
 */
export const listComments = internalQuery({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("comments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    // Oldest first (chronological reading order)
    rows.sort((a, b) => a._creationTime - b._creationTime);

    return Promise.all(
      rows.map(async (comment) => {
        const author = await ctx.db.get(comment.authorId);
        return {
          _id: comment._id,
          body: comment.body,
          createdAt: comment._creationTime,
          updatedAt: comment.updatedAt,
          parentCommentId: comment.parentCommentId,
          author: author
            ? {
                _id: author._id,
                name: author.name,
                email: author.email,
                avatarUrl: await resolveAvatarUrl(ctx, author),
              }
            : null,
        };
      }),
    );
  },
});

// ─── Search ──────────────────────────────────────────────────────────────────

/**
 * Search issues by title using the search index.
 * Internal only -- called from MCP after API key auth.
 */
export const searchIssues = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 10;
    const trimmed = args.query.trim();
    if (!trimmed) return [];

    const sight = await sightOf(ctx, args.userId, args.workspaceId);
    const results: Doc<"issues">[] = [];
    for await (const issue of ctx.db
      .query("issues")
      .withSearchIndex("search_title", (q) =>
        q.search("title", trimmed).eq("workspaceId", args.workspaceId),
      )) {
      if (results.length >= limit) break;
      if (await sight.issue(issue)) results.push(issue);
    }

    return results.map((issue) => ({
      _id: issue._id,
      title: issue.title,
      identifier: issue.identifier,
      status: issue.status,
      priority: issue.priority,
      type: issue.type ?? "story",
      teamId: issue.teamId,
    }));
  },
});

// ─── API Key Creator Resolution ─────────────────────────────────────────────

/**
 * Get the creator user ID associated with an API key.
 * Used to set the creatorId when creating issues via API.
 */
export const getApiKeyCreator = internalQuery({
  args: { apiKeyId: v.id("apiKeys") },
  handler: async (ctx, args) => {
    const apiKey = await ctx.db.get(args.apiKeyId);
    if (!apiKey) return null;
    return { createdById: apiKey.createdById };
  },
});

/** Platform role for a user. Replaces resolving it via an API key, which an
 * OAuth Grant does not have. */
/** Users are keyed by email across the app; better-auth identifies them by its
 * own id, so a Grant is resolved through the email in between. */
export const getUserByEmail = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();
  },
});

export const getUserPlatformRole = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    return user ? { platformRole: user.platformRole } : null;
  },
});

export const getApiKeyOwnerRole = internalQuery({
  args: { apiKeyId: v.id("apiKeys") },
  handler: async (ctx, args) => {
    const apiKey = await ctx.db.get(args.apiKeyId);
    if (!apiKey) return null;
    const user = await ctx.db.get(apiKey.createdById);
    if (!user) return null;
    return { createdById: apiKey.createdById, platformRole: user.platformRole };
  },
});

// ─── Workspaces ──────────────────────────────────────────────────────────────

/**
 * What a user may do in a workspace, as in the app: staff and superadmins reach every
 * workspace without being a member. Null when it is closed to them, or deleted.
 */
export const workspaceRole = internalQuery({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user || !(await ctx.db.get(args.workspaceId))) return null;
    return await workspaceRoleFor(ctx, user, args.workspaceId);
  },
});

/**
 * List workspaces a user has access to.
 * Internal only -- called from MCP for account-level API keys.
 */
export const listWorkspacesForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();

    const workspaces = await Promise.all(
      memberships.map(async (m) => {
        const ws = await ctx.db.get(m.workspaceId);
        if (!ws) return null;
        return {
          _id: ws._id,
          name: ws.name,
          slug: ws.slug,
          role: m.role,
        };
      }),
    );

    return workspaces.filter(Boolean);
  },
});
