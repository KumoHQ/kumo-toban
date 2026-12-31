/**
 * Issue CRUD operations.
 *
 * The core entity of the project management system. Issues carry a permanent
 * identifier minted from their workspace (e.g. "ACME-142") that survives a move
 * between teams, and support filtering, sub-issues, labels, activities, and
 * subscriber notifications.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, internalMutation, type MutationCtx } from "./_generated/server";
import type { Id, Doc } from "./_generated/dataModel";
import { withWorkspaceAccess, getAuthenticatedUser, resolveAvatarUrl, canAccessWorkspace } from "./lib/auth";
import { assertCanEditIssue, canEditIssue, ROLE_LEVELS } from "./lib/permissions";
import { allocateIdentifier } from "./lib/identifier";
import { assertInWorkspace } from "./lib/issuePointers";
import { issueByIdentifier, slimIssueRows, workflowStateLookup } from "./lib/issueReads";
import { isStaff } from "./lib/platformRoles";
import { filterVisibleIssues, hiddenDashboardWorkspaceIds, issueVisibility } from "./lib/visibility";
import { ROLE_FIELDS } from "./lib/roles";
import { sanitizeHtml } from "./lib/sanitizeHtml";
import {
  logFieldChange,
  logActivity,
  notifyAssigned,
  notifyUpdated,
  ensureSubscription,
  deleteIssueNotifications,
} from "./activities";

/** Issues point at their state by name: with a name the team doesn't have, an issue is in no column. */
async function assertTeamHasStatus(ctx: MutationCtx, teamId: Id<"teams">, status: string) {
  const state = await ctx.db
    .query("workflowStates")
    .withIndex("by_team", (q) => q.eq("teamId", teamId))
    .filter((q) => q.eq(q.field("name"), status))
    .first();
  if (state) return;
  const team = await ctx.db.get(teamId);
  throw new ConvexError(`${team?.name ?? "This team"} has no status called "${status}"`);
}

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List issues with flexible filtering.
 *
 * Uses the most selective index available, then applies remaining filters
 * in-memory. Returns issues sorted by sortOrder ascending with a computed
 * `identifier` field (e.g. "ENG-42").
 */
export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    teamId: v.optional(v.id("teams")),
    projectId: v.optional(v.id("projects")),
    status: v.optional(v.string()),
    priority: v.optional(
      v.union(
        v.literal("urgent"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low"),
        v.literal("none"),
      ),
    ),
    // Filter: user is assigned to any role (product lead, designer, developer, QA)
    assignedUserId: v.optional(v.id("users")),
    milestoneId: v.optional(v.id("milestones")),
    cycleId: v.optional(v.id("cycles")),
    parentIssueId: v.optional(v.id("issues")),
    includeArchived: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);

    // Pick the most selective index
    let issues: Doc<"issues">[];

    if (args.cycleId) {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_cycle", (q) => q.eq("cycleId", args.cycleId!))
        .collect();
    } else if (args.teamId && args.status) {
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
    } else if (args.milestoneId) {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_milestone", (q) =>
          q.eq("milestoneId", args.milestoneId!),
        )
        .collect();
    } else if (args.parentIssueId) {
      issues = await ctx.db
        .query("issues")
        .withIndex("by_parent", (q) =>
          q.eq("parentIssueId", args.parentIssueId!),
        )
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

    if (args.teamId && !args.status) {
      // Already filtered by index
    } else if (args.teamId) {
      filtered = filtered.filter((i) => i.teamId === args.teamId);
    }

    if (args.status && !(args.teamId && args.status)) {
      filtered = filtered.filter((i) => i.status === args.status);
    }

    // Only the by_project index narrows by project; teamId or cycleId wins over it.
    if (args.projectId) {
      filtered = filtered.filter((i) => i.projectId === args.projectId);
    }

    if (args.priority) {
      filtered = filtered.filter((i) => i.priority === args.priority);
    }

    if (args.assignedUserId) {
      filtered = filtered.filter((i) =>
        i.productLeadId === args.assignedUserId ||
        i.designerId === args.assignedUserId ||
        i.developerId === args.assignedUserId ||
        i.qaId === args.assignedUserId ||
        i.assigneeId === args.assignedUserId // backward compat
      );
    }

    if (args.milestoneId && args.teamId) {
      filtered = filtered.filter((i) => i.milestoneId === args.milestoneId);
    }

    if (args.parentIssueId && (args.teamId || args.projectId)) {
      filtered = filtered.filter(
        (i) => i.parentIssueId === args.parentIssueId,
      );
    }

    // Visibility pass — hide issues from private teams/projects, then archived ones
    const visible = await filterVisibleIssues(ctx, filtered, user, role, {
      includeArchived: args.includeArchived,
    });

    // Sort by sortOrder ascending
    visible.sort(
      (a, b) => a.sortOrder - b.sortOrder || a._creationTime - b._creationTime,
    );

    // Batch-fetch label associations for all visible issues
    const allIssueLabelRows = await Promise.all(
      visible.map((issue) =>
        ctx.db
          .query("issueLabels")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect(),
      ),
    );
    const labelIdsByIssue = new Map<string, string[]>();
    for (let i = 0; i < visible.length; i++) {
      labelIdsByIssue.set(
        visible[i]._id,
        allIssueLabelRows[i].map((row) => row.labelId),
      );
    }

    // Join with team for identifier
    const teamCache = new Map<string, Doc<"teams"> | null>();
    const milestoneCache = new Map<string, Doc<"milestones"> | null>();

    // Batch-fetch parent issue identifiers
    const parentIssueIds = new Set<string>();
    for (const issue of visible) {
      if (issue.parentIssueId) {
        parentIssueIds.add(issue.parentIssueId as string);
      }
    }
    const parentIdentifiers = new Map<string, string>();
    for (const pid of parentIssueIds) {
      const parentDoc = await ctx.db.get(pid as Id<"issues">);
      if (parentDoc) {
        let parentTeam = teamCache.get(parentDoc.teamId);
        if (parentTeam === undefined) {
          parentTeam = await ctx.db.get(parentDoc.teamId);
          teamCache.set(parentDoc.teamId, parentTeam);
        }
        if (parentTeam) {
          parentIdentifiers.set(pid, parentDoc.identifier);
        }
      }
    }

    const stateOf = await workflowStateLookup(ctx, visible);

    const issuesWithIdentifiers = await Promise.all(
      visible.map(async (issue) => {
        const state = stateOf(issue);
        let team = teamCache.get(issue.teamId);
        if (team === undefined) {
          team = await ctx.db.get(issue.teamId);
          teamCache.set(issue.teamId, team);
        }

        let milestoneName: string | undefined;
        if (issue.milestoneId) {
          const key = String(issue.milestoneId);
          let milestone = milestoneCache.get(key);
          if (milestone === undefined) {
            milestone = await ctx.db.get(issue.milestoneId);
            milestoneCache.set(key, milestone);
          }
          milestoneName = milestone?.name;
        }

        return {
          ...issue,
          identifier: issue.identifier,
          // The identifier no longer names the team, so cross-team views
          // (my-issues, search, command palette) surface it separately.
          teamName: team?.name,
          // Needed to label milestone groups without a second round trip.
          milestoneName,
          labelIds: labelIdsByIssue.get(issue._id) ?? [],
          // For the status mark, and for who has it (lib/roles.ts).
          statusType: state?.type,
          statusRole: state?.role,
          parentIssueIdentifier: issue.parentIssueId
            ? parentIdentifiers.get(issue.parentIssueId as string)
            : undefined,
        };
      }),
    );

    return issuesWithIdentifiers;
  },
});

/**
 * List ALL issues across every workspace.
 *
 * Restricted to staff / superadmin users. Returns each issue
 * enriched with workspace info, team identifier, and assignee details
 * so the unified dashboard can display and filter by workspace.
 */
export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUser(ctx);

    if (!isStaff(user.platformRole)) {
      throw new ConvexError("Access denied: requires staff role");
    }

    const hiddenWorkspaceIds = await hiddenDashboardWorkspaceIds(ctx, user);
    const allIssues = (await ctx.db.query("issues").collect()).filter(
      (i) => !hiddenWorkspaceIds.has(i.workspaceId),
    );

    // Batch-fetch unique workspaces, teams, projects and milestones
    const workspaceIds = [...new Set(allIssues.map((i) => i.workspaceId))];
    const teamIds = [...new Set(allIssues.map((i) => i.teamId))];
    const projectIds = [...new Set(allIssues.map((i) => i.projectId).filter(Boolean))] as Id<"projects">[];
    const milestoneIds = [
      ...new Set(allIssues.map((i) => i.milestoneId).filter(Boolean)),
    ] as Id<"milestones">[];

    const [workspaces, teams, projects, milestones] = await Promise.all([
      Promise.all(workspaceIds.map((id) => ctx.db.get(id))),
      Promise.all(teamIds.map((id) => ctx.db.get(id))),
      Promise.all(projectIds.map((id) => ctx.db.get(id))),
      Promise.all(milestoneIds.map((id) => ctx.db.get(id))),
    ]);

    const milestoneMap = new Map(
      milestones
        .filter(Boolean)
        .map((m) => [m!._id, { _id: m!._id, name: m!.name }]),
    );

    const workspaceMap = new Map(
      workspaces.filter(Boolean).map((w) => [w!._id, w!]),
    );

    // Exclude issues belonging to archived workspaces from the dashboard
    const archivedWorkspaceIds = new Set(
      workspaces.filter((w) => w?.isArchived).map((w) => w!._id),
    );
    const teamMap = new Map(
      teams.filter(Boolean).map((t) => [t!._id, t!]),
    );
    const projectMap = new Map(
      projects.filter(Boolean).map((p) => [p!._id, p!]),
    );

    const stateOf = await workflowStateLookup(ctx, allIssues);

    // Same rule as `list`: archived issues stay off the dashboard.
    const visibleIssues = allIssues.filter(
      (issue) => !issue.isArchived && !archivedWorkspaceIds.has(issue.workspaceId),
    );

    // Sort by updatedAt descending (most recent first)
    visibleIssues.sort((a, b) => (b.updatedAt ?? b._creationTime) - (a.updatedAt ?? a._creationTime));

    return visibleIssues.map((issue) => {
      const team = teamMap.get(issue.teamId);
      const workspace = workspaceMap.get(issue.workspaceId);
      const project = issue.projectId ? projectMap.get(issue.projectId) : undefined;

      const state = stateOf(issue);

      return {
        ...issue,
        identifier: issue.identifier,
        team: team
          ? { _id: team._id, name: team.name, identifier: team.identifier }
          : null,
        workspace: workspace
          ? { _id: workspace._id, name: workspace.name, slug: workspace.slug }
          : null,
        project: project ? { _id: project._id, name: project.name } : null,
        milestone: issue.milestoneId
          ? (milestoneMap.get(issue.milestoneId) ?? null)
          : null,
        statusType: state?.type,
        statusRole: state?.role,
      };
    });
  },
});

/**
 * Get a single issue by ID with full details:
 * team (for identifier), labels, sub-issue count, assignee, and creator.
 */
export const getById = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    await withWorkspaceAccess(ctx, issue.workspaceId);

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
    const subIssues = await ctx.db
      .query("issues")
      .withIndex("by_parent", (q) => q.eq("parentIssueId", args.issueId))
      .collect();

    // Resolve role-based assignees
    async function resolveUser(userId: Id<"users"> | undefined) {
      if (!userId) return null;
      const u = await ctx.db.get(userId);
      if (!u) return null;
      return {
        _id: u._id,
        name: u.name,
        email: u.email,
        avatarUrl: await resolveAvatarUrl(ctx, u),
        discordUserId: u.discordUserId,
      };
    }

    const [productLead, designer, developer, qa, creator] = await Promise.all([
      resolveUser(issue.productLeadId ?? issue.assigneeId), // fallback: old assignee → product lead
      resolveUser(issue.designerId),
      resolveUser(issue.developerId),
      resolveUser(issue.qaId),
      resolveUser(issue.creatorId),
    ]);

    return {
      ...issue,
      identifier,
      labels,
      subIssueCount: subIssues.length,
      productLead,
      designer,
      developer,
      qa,
      creator,
    };
  },
});

/**
 * Lookup an issue by its identifier (e.g. "ACME-142" or the legacy "QA-13").
 *
 * Scoped to the workspace because legacy identifiers are only unique there —
 * "DEV-13" exists in every workspace that has a DEV team.
 */
export const getByIdentifier = query({
  args: {
    workspaceId: v.id("workspaces"),
    identifier: v.string(),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId);

    const issue = await issueByIdentifier(ctx, args.workspaceId, args.identifier);
    if (!issue) {
      throw new ConvexError(`Issue ${args.identifier.toUpperCase()} not found`);
    }

    return issue;
  },
});

/**
 * getByIdentifier for the phone's search box and links: a miss returns null
 * instead of throwing, which useQuery would rethrow at the call site.
 */
export const findByIdentifier = query({
  args: {
    workspaceId: v.id("workspaces"),
    identifier: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);
    const issue = await issueByIdentifier(ctx, args.workspaceId, args.identifier);
    // The phone jumps to a typed identifier: it must not open an issue in a
    // private Team or Project the caller can't see.
    if (!issue || !(await issueVisibility(ctx, user, role, { includeArchived: true })(issue))) {
      return null;
    }
    return issue;
  },
});

/**
 * The phone's issue screen: the issue as a slim
 * row plus its description, type, project, cycle, parent, Roles and visible,
 * unarchived sub-issues. Null when the issue is gone or the caller can't see
 * it (workspace, private Team or Project), so the screen can say so instead of
 * throwing. Roles ignore the legacy `assigneeId`. `canEdit` is the
 * mutations' own edit rule and `canComment` is `comments.create`'s (member or
 * above), so the phone hides only what the server refuses.
 */
export const getForPhone = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue || !(await canAccessWorkspace(ctx, (await getAuthenticatedUser(ctx))._id, issue.workspaceId))) {
      return null;
    }
    const { user, role } = await withWorkspaceAccess(ctx, issue.workspaceId);
    const isVisible = issueVisibility(ctx, user, role, { includeArchived: true });
    if (!(await isVisible(issue))) return null;

    const children = await ctx.db.query("issues").withIndex("by_parent", (q) => q.eq("parentIssueId", issue._id)).collect();
    const subIssues = await filterVisibleIssues(ctx, children, user, role);
    subIssues.sort((a, b) => a.sortOrder - b.sortOrder || a._creationTime - b._creationTime);
    const [row, ...subIssueRows] = await slimIssueRows(ctx, [issue, ...subIssues]);

    const parent = issue.parentIssueId ? await ctx.db.get(issue.parentIssueId) : null;
    const project = issue.projectId ? await ctx.db.get(issue.projectId) : null;
    const cycle = issue.cycleId ? await ctx.db.get(issue.cycleId) : null;
    const person = async (userId: Id<"users"> | undefined) => {
      const u = userId ? await ctx.db.get(userId) : null;
      return u ? { _id: u._id, name: u.name, email: u.email, avatarUrl: await resolveAvatarUrl(ctx, u) } : null;
    };
    const [productLead, designer, developer, qa] = await Promise.all([
      person(issue.productLeadId), person(issue.designerId), person(issue.developerId), person(issue.qaId),
    ]);
    return {
      ...row,
      _creationTime: issue._creationTime,
      workspaceId: issue.workspaceId,
      description: issue.description ?? "",
      type: issue.type ?? "story",
      project: project && { _id: project._id, name: project.name },
      // Issues saved before the mutations checked this can still have another workspace's.
      cycle: cycle?.workspaceId === issue.workspaceId ? { _id: cycle._id, name: cycle.name } : null,
      parent: parent && (await isVisible(parent)) ? { _id: parent._id, identifier: parent.identifier, title: parent.title } : null,
      roles: { productLead, designer, developer, qa },
      subIssues: subIssueRows,
      canEdit: canEditIssue(role, user, issue),
      canComment: ROLE_LEVELS[role] >= ROLE_LEVELS.member,
    };
  },
});

/**
 * My issues on the phone: the visible,
 * unarchived issues where the caller holds any Role, as slim rows with the
 * state kind and the caller's Roles. Reads the Role indexes instead of the
 * whole workspace; the legacy `assigneeId` is ignored.
 */
export const listMine = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);
    const me = user._id;
    const ws = args.workspaceId;

    const held = await Promise.all([
      ctx.db.query("issues").withIndex("by_productLead_workspace", (q) => q.eq("productLeadId", me).eq("workspaceId", ws)).collect(),
      ctx.db.query("issues").withIndex("by_designer_workspace", (q) => q.eq("designerId", me).eq("workspaceId", ws)).collect(),
      ctx.db.query("issues").withIndex("by_developer_workspace", (q) => q.eq("developerId", me).eq("workspaceId", ws)).collect(),
      ctx.db.query("issues").withIndex("by_qa_workspace", (q) => q.eq("qaId", me).eq("workspaceId", ws)).collect(),
    ]);
    // One row per issue, however many Roles the caller holds on it.
    const byId = new Map(held.flat().map((issue) => [issue._id, issue]));

    const visible = await filterVisibleIssues(ctx, [...byId.values()], user, role);
    visible.sort((a, b) => a.sortOrder - b.sortOrder || a._creationTime - b._creationTime);

    const rows = await slimIssueRows(ctx, visible);
    return rows.map((row, i) => ({
      ...row,
      myRoles: ROLE_FIELDS.filter(([, field]) => visible[i][field] === me).map(([name]) => name),
    }));
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Create a new issue with auto-numbering and full side-effect handling:
 * - Atomic team counter increment
 * - Default workflow state resolution
 * - Sort order calculation
 * - Label associations
 * - Activity log entry
 * - Creator subscription
 * - Assignee notification and subscription
 */
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    teamId: v.id("teams"),
    title: v.string(),
    description: v.optional(v.string()),
    priority: v.optional(
      v.union(
        v.literal("urgent"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low"),
        v.literal("none"),
      ),
    ),
    type: v.optional(
      v.union(
        v.literal("story"),
        v.literal("bug"),
        v.literal("enhancement"),
        v.literal("task"),
      ),
    ),
    // Roles
    productLeadId: v.optional(v.id("users")),
    designerId: v.optional(v.id("users")),
    developerId: v.optional(v.id("users")),
    qaId: v.optional(v.id("users")),
    projectId: v.optional(v.id("projects")),
    milestoneId: v.optional(v.id("milestones")),
    parentIssueId: v.optional(v.id("issues")),
    dueDate: v.optional(v.number()),
    startDate: v.optional(v.number()),
    estimate: v.optional(v.number()),
    labelIds: v.optional(v.array(v.id("labels"))),
    cycleId: v.optional(v.id("cycles")),
    // The create form has always shown a status picker; until now it was
    // collected and dropped, so every issue silently landed in the default.
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });

    // Verify team belongs to workspace
    const team = await ctx.db.get(args.teamId);
    if (!team || team.workspaceId !== args.workspaceId) {
      throw new ConvexError("Team not found in this workspace");
    }
    await assertInWorkspace(ctx, args.workspaceId, args);

    // Numbered per workspace, not per team, so the identifier survives a move
    const { identifier, number: newNumber } = await allocateIdentifier(
      ctx,
      args.workspaceId,
    );

    // Get workflow state for this team: the requested one if it exists there,
    // otherwise the team's default.
    let statusName: string;
    if (args.status) {
      await assertTeamHasStatus(ctx, args.teamId, args.status);
      statusName = args.status;
    } else {
      const defaultState = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
        .filter((q) => q.eq(q.field("isDefault"), true))
        .first();
      statusName = defaultState ? defaultState.name : "Backlog";
    }

    // Calculate sortOrder.
    // - Subtasks: append to the bottom of the parent's children.
    // - Top-level issues: append to the bottom of this team+status.
    let sortOrder: number;
    if (args.parentIssueId) {
      const lastSibling = await ctx.db
        .query("issues")
        .withIndex("by_parent", (q) =>
          q.eq("parentIssueId", args.parentIssueId!),
        )
        .collect()
        .then((rows) =>
          rows.reduce<Doc<"issues"> | null>(
            (max, row) =>
              max === null || row.sortOrder > max.sortOrder ? row : max,
            null,
          ),
        );
      sortOrder = lastSibling ? lastSibling.sortOrder + 1024 : 1024;
    } else {
      // True bottom of the column. `.order("desc").first()` on this index
      // returns the most recently CREATED issue, not the highest sortOrder —
      // after any drag-reordering those diverge, which used to drop new
      // tickets into the middle of the column.
      const maxSortOrder = await ctx.db
        .query("issues")
        .withIndex("by_team_status", (q) =>
          q.eq("teamId", args.teamId).eq("status", statusName),
        )
        .collect()
        .then((rows) => rows.reduce((max, row) => Math.max(max, row.sortOrder), 0));
      sortOrder = maxSortOrder + 1000;
    }

    // Validate parentIssueId if provided
    if (args.parentIssueId) {
      const parent = await ctx.db.get(args.parentIssueId);
      if (!parent) {
        throw new Error("Parent issue not found");
      }
      if (parent.teamId !== args.teamId) {
        throw new Error("Parent issue must be in the same team");
      }
      if (parent.parentIssueId) {
        throw new Error("Cannot create sub-issue of a sub-issue (single-level nesting only)");
      }
    }

    // Validate startDate <= dueDate
    if (args.startDate !== undefined && args.dueDate !== undefined) {
      if (args.startDate > args.dueDate) {
        throw new ConvexError("Start date must be before or equal to due date");
      }
    }

    // Insert the issue
    const issueId = await ctx.db.insert("issues", {
      workspaceId: args.workspaceId,
      teamId: args.teamId,
      number: newNumber,
      identifier,
      title: args.title,
      description: args.description && sanitizeHtml(args.description),
      status: statusName,
      priority: args.priority ?? "none",
      type: args.type ?? "story",
      productLeadId: args.productLeadId,
      designerId: args.designerId,
      developerId: args.developerId,
      qaId: args.qaId,
      projectId: args.projectId,
      milestoneId: args.milestoneId,
      parentIssueId: args.parentIssueId,
      dueDate: args.dueDate,
      startDate: args.startDate,
      estimate: args.estimate,
      cycleId: args.cycleId,
      sortOrder,
      creatorId: user._id,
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

    // Log activity
    await logActivity(ctx, issueId, args.workspaceId, user._id, "created");

    // Subscribe creator
    await ensureSubscription(ctx, issueId, user._id);

    // Notify and subscribe role assignees
    await notifyAssigned(ctx, issueId, args.workspaceId, user._id, args);

    return { issueId, identifier };
  },
});

/**
 * Update an existing issue.
 *
 * Logs activity for each changed field, notifies subscribers,
 * and handles assignee change notifications.
 */
export const update = mutation({
  args: {
    issueId: v.id("issues"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    status: v.optional(v.string()),
    priority: v.optional(
      v.union(
        v.literal("urgent"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low"),
        v.literal("none"),
      ),
    ),
    type: v.optional(
      v.union(
        v.literal("story"),
        v.literal("bug"),
        v.literal("enhancement"),
        v.literal("task"),
      ),
    ),
    // Roles and the fields below: omit = unchanged, null = clear, as in
    // api/internal.ts updateIssue.
    productLeadId: v.optional(v.union(v.id("users"), v.null())),
    designerId: v.optional(v.union(v.id("users"), v.null())),
    developerId: v.optional(v.union(v.id("users"), v.null())),
    qaId: v.optional(v.union(v.id("users"), v.null())),
    projectId: v.optional(v.union(v.id("projects"), v.null())),
    milestoneId: v.optional(v.union(v.id("milestones"), v.null())),
    dueDate: v.optional(v.union(v.number(), v.null())),
    startDate: v.optional(v.union(v.number(), v.null())),
    estimate: v.optional(v.union(v.number(), v.null())),
    cycleId: v.optional(v.union(v.id("cycles"), v.null())),
    parentIssueId: v.optional(v.union(v.id("issues"), v.null())),
    // Replace-set: when provided, the issue's labels become exactly this set.
    // Pass [] to clear all labels. Omit to leave labels unchanged.
    labelIds: v.optional(v.array(v.id("labels"))),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    const { user, role } = await withWorkspaceAccess(
      ctx,
      issue.workspaceId,
      { requireRole: "member" },
    );

    // Labelling is triage, not editing: any workspace member may relabel any
    // issue, so a label-only update skips the creator/assignee gate below.
    const { issueId: _id, labelIds: _labels, ...nonLabelArgs } = args;
    const labelsOnly = Object.values(nonLabelArgs).every((v) => v === undefined);

    // Permission check: members can only edit issues they created or hold a Role on
    if (!labelsOnly) assertCanEditIssue(role, user, issue);
    await assertInWorkspace(ctx, issue.workspaceId, args);

    // Build updates and log field changes
    const updates: Record<string, unknown> = {};

    if (args.title !== undefined && args.title !== issue.title) {
      await logFieldChange(
        ctx, args.issueId, issue.workspaceId, user._id,
        "title", issue.title, args.title,
      );
      updates.title = args.title;
    }

    const description = args.description && sanitizeHtml(args.description);
    if (description !== undefined && description !== issue.description) {
      await logFieldChange(
        ctx, args.issueId, issue.workspaceId, user._id,
        "description", issue.description, description,
      );
      updates.description = description;
    }

    if (args.status !== undefined && args.status !== issue.status) {
      await assertTeamHasStatus(ctx, issue.teamId, args.status);
      await logFieldChange(
        ctx, args.issueId, issue.workspaceId, user._id,
        "status", issue.status, args.status,
      );
      updates.status = args.status;
    }

    if (args.priority !== undefined && args.priority !== issue.priority) {
      await logFieldChange(
        ctx, args.issueId, issue.workspaceId, user._id,
        "priority", issue.priority, args.priority,
      );
      updates.priority = args.priority;
    }

    if (args.type !== undefined && args.type !== (issue.type ?? "story")) {
      await logFieldChange(
        ctx, args.issueId, issue.workspaceId, user._id,
        "type", issue.type ?? "story", args.type,
      );
      updates.type = args.type;
    }

    // Handle role-based assignee changes
    const roleFields = ["productLeadId", "designerId", "developerId", "qaId"] as const;
    const roleLabels: Record<string, string> = {
      productLeadId: "product lead",
      designerId: "designer",
      developerId: "developer",
      qaId: "QA",
    };

    const newHolders: Partial<Record<(typeof roleFields)[number], Id<"users">>> = {};
    const formerHolders: Id<"users">[] = []; // losing a Role doesn't notify
    for (const field of roleFields) {
      if (args[field] !== undefined) {
        const oldId = (issue as Record<string, unknown>)[field] as Id<"users"> | undefined;
        // null clears; patching a key to undefined removes the field.
        const newId = args[field] ?? undefined;

        if (oldId !== newId) {
          const oldName = oldId ? (await ctx.db.get(oldId))?.name : undefined;
          const newName = newId ? (await ctx.db.get(newId))?.name : undefined;
          await logFieldChange(
            ctx, args.issueId, issue.workspaceId, user._id,
            roleLabels[field], oldName ?? undefined, newName ?? undefined,
          );
          updates[field] = newId;
          newHolders[field] = newId;
          if (oldId) formerHolders.push(oldId);
        }
      }
    }

    if (args.projectId !== undefined) {
      const oldProject = issue.projectId ?? undefined;
      const newProject = args.projectId ?? undefined;

      if (oldProject !== newProject) {
        const oldName = oldProject ? (await ctx.db.get(oldProject))?.name : undefined;
        const newName = newProject ? (await ctx.db.get(newProject))?.name : undefined;
        await logFieldChange(
          ctx, args.issueId, issue.workspaceId, user._id,
          "projectId", oldName ?? undefined, newName ?? undefined,
        );
        updates.projectId = newProject;
      }
    }

    if (args.milestoneId !== undefined) {
      const oldMilestone = issue.milestoneId ?? undefined;
      const newMilestone = args.milestoneId ?? undefined;

      if (oldMilestone !== newMilestone) {
        const oldName = oldMilestone ? (await ctx.db.get(oldMilestone))?.name : undefined;
        const newName = newMilestone ? (await ctx.db.get(newMilestone))?.name : undefined;
        await logFieldChange(
          ctx, args.issueId, issue.workspaceId, user._id,
          "milestoneId", oldName ?? undefined, newName ?? undefined,
        );
        updates.milestoneId = newMilestone;
      }
    }

    if (args.dueDate !== undefined) {
      const oldDue = issue.dueDate ?? undefined;
      const newDue = args.dueDate === null ? undefined : args.dueDate;

      // Cross-validate with startDate
      const effectiveStartDate = args.startDate !== undefined
        ? (args.startDate === null ? undefined : args.startDate)
        : issue.startDate;
      if (newDue !== undefined && effectiveStartDate !== undefined && effectiveStartDate > newDue) {
        throw new ConvexError("Start date must be before or equal to due date");
      }

      if (oldDue !== newDue) {
        await logFieldChange(
          ctx, args.issueId, issue.workspaceId, user._id,
          "dueDate",
          oldDue !== undefined ? String(oldDue) : undefined,
          newDue !== undefined ? String(newDue) : undefined,
        );
        updates.dueDate = newDue;
      }
    }

    if (args.startDate !== undefined) {
      const oldStart = issue.startDate ?? undefined;
      const newStart = args.startDate === null ? undefined : args.startDate;

      // Cross-validate with dueDate
      const effectiveDueDate = args.dueDate !== undefined
        ? (args.dueDate === null ? undefined : args.dueDate)
        : issue.dueDate;
      if (newStart !== undefined && effectiveDueDate !== undefined && newStart > effectiveDueDate) {
        throw new ConvexError("Start date must be before or equal to due date");
      }

      if (oldStart !== newStart) {
        await logFieldChange(
          ctx, args.issueId, issue.workspaceId, user._id,
          "startDate",
          oldStart !== undefined ? String(oldStart) : undefined,
          newStart !== undefined ? String(newStart) : undefined,
        );
        updates.startDate = newStart;
      }
    }

    if (args.estimate !== undefined) {
      const oldEst = issue.estimate ?? undefined;
      const newEst = args.estimate ?? undefined;

      if (oldEst !== newEst) {
        await logFieldChange(
          ctx, args.issueId, issue.workspaceId, user._id,
          "estimate",
          oldEst !== undefined ? String(oldEst) : undefined,
          newEst !== undefined ? String(newEst) : undefined,
        );
        updates.estimate = newEst;
      }
    }

    if (args.cycleId !== undefined) {
      updates.cycleId = args.cycleId ?? undefined;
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

    // Parent issue
    if (args.parentIssueId !== undefined) {
      if (args.parentIssueId === null) {
        // Clear parent
        updates.parentIssueId = undefined;
      } else {
        // Validate
        if (args.parentIssueId === args.issueId) {
          throw new Error("Issue cannot be its own parent");
        }
        const parentIssue = await ctx.db.get(args.parentIssueId);
        if (!parentIssue) {
          throw new Error("Parent issue not found");
        }
        if (parentIssue.teamId !== issue.teamId) {
          throw new Error("Parent issue must be in the same team");
        }
        if (parentIssue.parentIssueId) {
          throw new Error("Cannot nest under a sub-issue (single-level nesting only)");
        }
        // Check if this issue has children (can't become a sub-issue)
        const children = await ctx.db
          .query("issues")
          .withIndex("by_parent", (q) => q.eq("parentIssueId", args.issueId))
          .first();
        if (children) {
          throw new Error("Issues with sub-issues cannot become sub-issues themselves");
        }
        updates.parentIssueId = args.parentIssueId;
      }

      // Log activity
      const oldParentId = issue.parentIssueId;
      const newParentId = args.parentIssueId;
      if (oldParentId !== newParentId) {
        let oldName: string | undefined;
        let newName: string | undefined;
        if (oldParentId) {
          const oldParent = await ctx.db.get(oldParentId);
          if (oldParent) {
            const oldTeam = await ctx.db.get(oldParent.teamId);
            oldName = oldTeam ? oldParent.identifier : undefined;
          }
        }
        if (newParentId && newParentId !== null) {
          const newParent = await ctx.db.get(newParentId);
          if (newParent) {
            const newTeam = await ctx.db.get(newParent.teamId);
            newName = newTeam ? newParent.identifier : undefined;
          }
        }
        await logFieldChange(
          ctx, args.issueId, issue.workspaceId, user._id,
          "parent issue", oldName, newName,
        );
      }
    }

    // Apply updates if any fields changed
    if (Object.keys(updates).length > 0) {
      updates.updatedAt = Date.now();
      await ctx.db.patch(args.issueId, updates);

      // New role holders get "assigned"; the other followers get "updated"
      const assigned = await notifyAssigned(
        ctx, args.issueId, issue.workspaceId, user._id, newHolders,
      );
      await notifyUpdated(
        ctx, issue, { ...issue, ...updates }, user._id,
        [...Object.keys(updates), ...(args.labelIds !== undefined ? ["labels"] : [])],
        [...assigned, ...formerHolders],
      );
    }

    return args.issueId;
  },
});

/**
 * Hard delete an issue and cascade to all related records.
 * Requires admin+ role.
 */
export const remove = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    const { user, role } = await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });

    // Only admins or the issue creator can delete
    const isAdmin = role === "admin" || role === "owner";
    const isCreator = issue.creatorId === user._id;
    if (!isAdmin && !isCreator) {
      throw new ConvexError("Only admins or the issue creator can delete issues");
    }

    // Detach child issues (clear their parentIssueId)
    const childIssues = await ctx.db
      .query("issues")
      .withIndex("by_parent", (q) => q.eq("parentIssueId", args.issueId))
      .collect();
    for (const child of childIssues) {
      await ctx.db.patch(child._id, { parentIssueId: undefined });
    }

    // Cascade: issueLabels
    const issueLabels = await ctx.db
      .query("issueLabels")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    await Promise.all(issueLabels.map((il) => ctx.db.delete(il._id)));

    // Cascade: issueRelations (both directions)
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

    // Cascade: checklists
    const checklists = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    await Promise.all(checklists.map((c) => ctx.db.delete(c._id)));

    // Cascade: attachments (also delete storage)
    const attachments = await ctx.db
      .query("attachments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    await Promise.all(
      attachments.map(async (a) => {
        if (a.storageId) await ctx.storage.delete(a.storageId);
        await ctx.db.delete(a._id);
      }),
    );

    // Delete the issue
    await ctx.db.delete(args.issueId);

    return null;
  },
});

/**
 * Archive an issue (soft-hide). Requires member+ access.
 */
export const archive = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });

    await ctx.db.patch(args.issueId, { isArchived: true });
    return null;
  },
});

/**
 * Unarchive an issue. Requires member+ access.
 */
export const unarchive = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });

    await ctx.db.patch(args.issueId, { isArchived: false });
    return null;
  },
});

/**
 * Update an issue's sort order for drag-and-drop reordering.
 * Requires member+ access.
 */
export const updateSortOrder = mutation({
  args: {
    issueId: v.id("issues"),
    sortOrder: v.number(),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });

    await ctx.db.patch(args.issueId, {
      sortOrder: args.sortOrder,
      updatedAt: Date.now(),
    });

    return args.issueId;
  },
});

/**
 * Re-space every child of `parentIssueId` so their `sortOrder` values are
 * clean integer multiples of 1024 in their current sorted order.
 *
 * Called lazily by the client when a midpoint reorder would produce a gap
 * below a precision threshold. Safe to call at any time; it's idempotent
 * (calling it twice in a row yields the same state after the first call).
 *
 * Requires member+ access to the parent's workspace.
 */
export const renumberChildren = mutation({
  args: { parentIssueId: v.id("issues") },
  handler: async (ctx, args) => {
    const parent = await ctx.db.get(args.parentIssueId);
    if (!parent) {
      throw new ConvexError("Parent issue not found");
    }

    await withWorkspaceAccess(ctx, parent.workspaceId, {
      requireRole: "member",
    });

    const children = await ctx.db
      .query("issues")
      .withIndex("by_parent", (q) =>
        q.eq("parentIssueId", args.parentIssueId),
      )
      .collect();

    children.sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a._creationTime - b._creationTime,
    );

    const now = Date.now();
    for (const [i, child] of children.entries()) {
      const next = (i + 1) * 1024;
      if (child.sortOrder !== next) {
        await ctx.db.patch(child._id, {
          sortOrder: next,
          updatedAt: now,
        });
      }
    }

    return null;
  },
});

/**
 * Move an issue to a different project (or unlink from project).
 * Clears milestoneId when moving between projects. Logs activity.
 */
export const moveToProject = mutation({
  args: {
    issueId: v.id("issues"),
    projectId: v.optional(v.id("projects")),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    const { user } = await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });

    const oldProjectId = issue.projectId ?? undefined;
    const newProjectId = args.projectId;

    // Verify new project belongs to same workspace
    if (newProjectId) {
      const project = await ctx.db.get(newProjectId);
      if (!project || project.workspaceId !== issue.workspaceId) {
        throw new ConvexError("Project not found in this workspace");
      }
    }

    const oldProjName = oldProjectId ? (await ctx.db.get(oldProjectId))?.name : undefined;
    const newProjName = newProjectId ? (await ctx.db.get(newProjectId))?.name : undefined;
    await logFieldChange(
      ctx, args.issueId, issue.workspaceId, user._id,
      "projectId", oldProjName ?? undefined, newProjName ?? undefined,
    );

    const updates: Record<string, unknown> = {
      projectId: newProjectId,
      updatedAt: Date.now(),
    };

    // Clear milestone when moving projects
    if (oldProjectId !== newProjectId) {
      updates.milestoneId = undefined;
    }

    await ctx.db.patch(args.issueId, updates);

    return args.issueId;
  },
});

/**
 * Move an issue to a different team.
 *
 * Assigns a new number in the target team, resets status to the target
 * team's default workflow state, and logs a "moved" activity.
 */
export const moveToTeam = mutation({
  args: {
    issueId: v.id("issues"),
    targetTeamId: v.id("teams"),
    targetStatus: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    if (issue.teamId === args.targetTeamId) {
      throw new ConvexError("Issue is already in this team");
    }

    const { user, role } = await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });
    assertCanEditIssue(role, user, issue);

    // Verify target team belongs to same workspace
    const targetTeam = await ctx.db.get(args.targetTeamId);
    if (!targetTeam || targetTeam.workspaceId !== issue.workspaceId) {
      throw new ConvexError("Target team not found in this workspace");
    }

    const sourceTeam = await ctx.db.get(issue.teamId);

    // The issue keeps its number and identifier. Renaming it here is exactly
    // what broke links pasted into chat, git branches and PR titles.

    // Determine status: use provided targetStatus if valid, otherwise default
    let newStatus: string;
    if (args.targetStatus) {
      const matchingState = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", args.targetTeamId))
        .filter((q) => q.eq(q.field("name"), args.targetStatus!))
        .first();
      if (!matchingState) {
        throw new ConvexError("Selected status does not exist in the target team");
      }
      newStatus = matchingState.name;
    } else {
      const defaultState = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", args.targetTeamId))
        .filter((q) => q.eq(q.field("isDefault"), true))
        .first();
      newStatus = defaultState ? defaultState.name : "Backlog";
    }

    // Calculate sort order in new team
    const lastIssue = await ctx.db
      .query("issues")
      .withIndex("by_team_status", (q) =>
        q.eq("teamId", args.targetTeamId).eq("status", newStatus),
      )
      .order("desc")
      .first();

    const sortOrder = lastIssue ? lastIssue.sortOrder + 1000 : 1000;

    // Update the issue
    const placement = { teamId: args.targetTeamId, status: newStatus, sortOrder, updatedAt: Date.now() };
    await ctx.db.patch(args.issueId, placement);

    // Not identifiers: the identifier no longer changes on a move, so logging
    // it on both sides would record the same string twice.
    await ctx.db.insert("activities", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      actorId: user._id,
      type: "moved",
      oldValue: `${sourceTeam?.name ?? "Unknown team"} · ${issue.status}`,
      fromTeamId: issue.teamId,
      newValue: `${targetTeam.name} · ${newStatus}`,
    });
    // A Team move counts as a status change.
    await notifyUpdated(ctx, issue, { ...issue, ...placement }, user._id, ["team"]);

    return {
      issueId: args.issueId,
      identifier: issue.identifier,
    };
  },
});

/**
 * Move several issues to another team in one operation.
 *
 * Each team has its own statuses, so a moved issue cannot keep the one it had. The whole batch lands in one
 * chosen status, and each issue's previous team and status are recorded in its
 * activity so the discarded information is still readable.
 *
 * All-or-nothing: every issue is validated before anything moves, because a
 * half-completed move across teams leaves no way to tell what landed where.
 * An issue already in the target team is skipped rather than treated as an
 * error — that is a no-op, not a mistake.
 *
 * Sub-issues are not carried along. They often sit in a different team from their
 * parent (the work moves through design, dev and QA while the parent story stays
 * put), so cascading would move them unasked, invisibly and in bulk.
 *
 * A `member` may move only issues they created or hold a Role on, the same
 * rule as `update`. Like `moveToTeam`, each move notifies the issue's
 * followers as a status change.
 */
export const bulkMoveToTeam = mutation({
  args: {
    issueIds: v.array(v.id("issues")),
    targetTeamId: v.id("teams"),
    targetStatus: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.issueIds.length === 0) return { moved: 0, skipped: 0 };

    const targetTeam = await ctx.db.get(args.targetTeamId);
    if (!targetTeam) throw new ConvexError("Target team not found");

    const { user, role } = await withWorkspaceAccess(ctx, targetTeam.workspaceId, {
      requireRole: "member",
    });

    // Validate everything up front so nothing moves unless all of it can.
    const toMove: Doc<"issues">[] = [];
    let skipped = 0;
    for (const issueId of args.issueIds) {
      const issue = await ctx.db.get(issueId);
      if (!issue) throw new ConvexError("Issue not found");
      if (issue.workspaceId !== targetTeam.workspaceId) {
        throw new ConvexError(
          "Every issue must belong to the same workspace as the target team",
        );
      }
      if (issue.teamId === args.targetTeamId) {
        skipped++;
        continue;
      }
      // A member may move only issues they created or hold a Role on.
      assertCanEditIssue(role, user, issue);
      toMove.push(issue);
    }

    if (toMove.length === 0) return { moved: 0, skipped };

    let newStatus: string;
    if (args.targetStatus) {
      const matching = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", args.targetTeamId))
        .filter((q) => q.eq(q.field("name"), args.targetStatus!))
        .first();
      if (!matching) {
        throw new ConvexError("Selected status does not exist in the target team");
      }
      newStatus = matching.name;
    } else {
      const defaultState = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", args.targetTeamId))
        .filter((q) => q.eq(q.field("isDefault"), true))
        .first();
      newStatus = defaultState ? defaultState.name : "Backlog";
    }

    const lastIssue = await ctx.db
      .query("issues")
      .withIndex("by_team_status", (q) =>
        q.eq("teamId", args.targetTeamId).eq("status", newStatus),
      )
      .order("desc")
      .first();
    let sortOrder = lastIssue ? lastIssue.sortOrder + 1000 : 1000;

    const now = Date.now();
    const sourceTeamNames = new Map<string, string>();
    const statesByTeam = new Map();

    for (const issue of toMove) {
      let sourceName = sourceTeamNames.get(String(issue.teamId));
      if (sourceName === undefined) {
        const sourceTeam = await ctx.db.get(issue.teamId);
        sourceName = sourceTeam ? sourceTeam.name : "Unknown team";
        sourceTeamNames.set(String(issue.teamId), sourceName);
      }

      const placement = { teamId: args.targetTeamId, status: newStatus, sortOrder, updatedAt: now };
      await ctx.db.patch(issue._id, placement);
      sortOrder += 1000;

      // Identifiers survive a move, so both sides name the team and the
      // status — the status is the only thing actually lost here.
      await ctx.db.insert("activities", {
        issueId: issue._id,
        workspaceId: issue.workspaceId,
        actorId: user._id,
        type: "moved",
        oldValue: `${sourceName} · ${issue.status}`,
        fromTeamId: issue.teamId,
        newValue: `${targetTeam.name} · ${newStatus}`,
      });
      // The Inbox fills but nothing pushes: a push per issue would flood followers, and a big move
      // would pass Convex's 1000 scheduled functions per mutation.
      await notifyUpdated(ctx, issue, { ...issue, ...placement }, user._id, ["team"], [], { push: false, statesByTeam });
    }

    return { moved: toMove.length, skipped };
  },
});

// ─── Internal Mutations (Agent) ──────────────────────────────────────────

/**
 * Create an issue from the AI agent. Internal only — bypasses permission checks
 * since the agent runs on behalf of the user who initiated the chat.
 */
export const createFromAgent = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    teamId: v.id("teams"),
    title: v.string(),
    description: v.optional(v.string()),
    parentIssueId: v.optional(v.id("issues")),
    creatorId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team) throw new Error("Team not found");

    const { identifier, number: newNumber } = await allocateIdentifier(
      ctx,
      args.workspaceId,
    );

    // Find the default status for this team
    const defaultState = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .filter((q) => q.eq(q.field("isDefault"), true))
      .first();
    const statusName = defaultState?.name ?? "Backlog";

    // Get sort order
    const lastIssue = await ctx.db
      .query("issues")
      .withIndex("by_team_status", (q) =>
        q.eq("teamId", args.teamId).eq("status", statusName),
      )
      .order("desc")
      .first();
    const sortOrder = lastIssue ? lastIssue.sortOrder + 1000 : 1000;

    const issueId = await ctx.db.insert("issues", {
      workspaceId: args.workspaceId,
      teamId: args.teamId,
      number: newNumber,
      identifier,
      title: args.title,
      description: args.description && sanitizeHtml(args.description),
      status: statusName,
      priority: "none",
      type: "story",
      sortOrder,
      creatorId: args.creatorId,
      parentIssueId: args.parentIssueId,
    });

    return { issueId, identifier };
  },
});

/**
 * Update issue description from the AI agent. Internal only.
 */
export const updateDescriptionFromAgent = internalMutation({
  args: {
    issueId: v.id("issues"),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.issueId, {
      description: sanitizeHtml(args.description),
      updatedAt: Date.now(),
    });
  },
});

/**
 * Bulk update multiple issues at once. Applies the same field changes to all.
 */
export const bulkUpdate = mutation({
  args: {
    issueIds: v.array(v.id("issues")),
    status: v.optional(v.string()),
    priority: v.optional(
      v.union(
        v.literal("urgent"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low"),
        v.literal("none"),
      ),
    ),
    productLeadId: v.optional(v.id("users")),
    developerId: v.optional(v.id("users")),
    designerId: v.optional(v.id("users")),
    qaId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    if (args.issueIds.length === 0) return;

    // Verify access from the first issue
    const firstIssue = await ctx.db.get(args.issueIds[0]!);
    if (!firstIssue) throw new ConvexError("Issue not found");

    const { user, role } = await withWorkspaceAccess(ctx, firstIssue.workspaceId, {
      requireRole: "member",
    });

    const updates: Record<string, unknown> = {};
    if (args.status !== undefined) updates.status = args.status;
    if (args.priority !== undefined) updates.priority = args.priority;
    if (args.productLeadId !== undefined) updates.productLeadId = args.productLeadId;
    if (args.developerId !== undefined) updates.developerId = args.developerId;
    if (args.designerId !== undefined) updates.designerId = args.designerId;
    if (args.qaId !== undefined) updates.qaId = args.qaId;

    if (Object.keys(updates).length === 0) return;

    updates.updatedAt = Date.now();

    // Every id is verified, not just the first. Checking one and trusting the
    // rest lets a caller update issues in a workspace they cannot access.
    const issues: Doc<"issues">[] = [];
    for (const issueId of new Set(args.issueIds)) {
      const issue = await ctx.db.get(issueId);
      if (!issue) throw new ConvexError("Issue not found");
      if (issue.workspaceId !== firstIssue.workspaceId) {
        throw new ConvexError("All issues must belong to the same workspace");
      }
      assertCanEditIssue(role, user, issue);
      issues.push(issue);
    }

    if (args.status !== undefined) {
      const moving = issues.filter((issue) => issue.status !== args.status);
      for (const teamId of new Set(moving.map((issue) => issue.teamId))) await assertTeamHasStatus(ctx, teamId, args.status);
    }

    const statesByTeam = new Map();
    for (const issue of issues) {
      const changed = Object.keys(updates).filter((f) => f !== "updatedAt" && issue[f as keyof typeof issue] !== updates[f]);
      if (changed.includes("status")) {
        await logFieldChange(ctx, issue._id, issue.workspaceId, user._id, "status", issue.status, args.status);
      }
      await ctx.db.patch(issue._id, updates);
      // Only people newly given a Role and whoever now has the issue are told, and as in a bulk Team move nothing pushes.
      const newHolders = Object.fromEntries(ROLE_FIELDS.flatMap(([, field]) => (changed.includes(field) ? [[field, args[field]]] : [])));
      const assigned = await notifyAssigned(ctx, issue._id, issue.workspaceId, user._id, newHolders, { push: false });
      await notifyUpdated(ctx, issue, { ...issue, ...updates }, user._id, changed, assigned, { push: false, statesByTeam, followers: false });
    }

    // Other fields are logged once, on the first issue.
    if (args.status === undefined) {
      await logActivity(ctx, args.issueIds[0]!, firstIssue.workspaceId, user._id, "updated");
    }
  },
});

// ─── Internal Queries ────────────────────────────────────────────────────────
