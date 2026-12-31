/**
 * Workspace AI chat — internal queries for tool data retrieval.
 *
 * These queries provide workspace context to the AI agent's tools. The action
 * that calls them (workspaceChatActions.ts) runs with nobody signed in, so each
 * takes the person who asked and reads only what they could open themselves.
 */

import { ConvexError, v } from "convex/values";
import { internalQuery, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { workspaceRoleFor } from "./lib/auth";
import { issueByIdentifier, workflowStateLookup } from "./lib/issueReads";
import { holderOf } from "./lib/roles";
import { canAccessProject, canAccessTeam, issueVisibility } from "./lib/visibility";

const readerArgs = { workspaceId: v.id("workspaces"), userId: v.id("users") };

/** The person asking, and what they may see in the workspace. */
async function readerOf(ctx: QueryCtx, args: { workspaceId: Id<"workspaces">; userId: Id<"users"> }) {
  const [workspace, user] = await Promise.all([ctx.db.get(args.workspaceId), ctx.db.get(args.userId)]);
  const role = user && (await workspaceRoleFor(ctx, user, args.workspaceId));
  if (!workspace || !user || !role) throw new ConvexError("Access denied");

  const visible = async <T>(rows: T[], check: (row: T) => Promise<boolean>) => {
    const seen = await Promise.all(rows.map(check));
    return rows.filter((_, i) => seen[i]);
  };
  return {
    workspace,
    user,
    role,
    issueIsVisible: issueVisibility(ctx, user, role),
    teams: async () =>
      visible(
        await ctx.db.query("teams").withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId)).collect(),
        (team) => canAccessTeam(ctx, team, user._id, user.platformRole, role),
      ),
    projects: async () =>
      visible(
        await ctx.db.query("projects").withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId)).collect(),
        (project) => canAccessProject(ctx, project, user._id, user.platformRole, role),
      ),
  };
}

const isOpen = (state: Doc<"workflowStates">) => state.type !== "completed" && state.type !== "cancelled";

/** The issues of a team in each of the Workflow states that pass `wanted`. */
async function issuesByState(ctx: QueryCtx, teamId: Id<"teams">, wanted: (state: Doc<"workflowStates">) => boolean) {
  const states = await ctx.db.query("workflowStates").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect();
  return await Promise.all(
    states.filter(wanted).map(async (state) => ({
      state,
      issues: await ctx.db
        .query("issues")
        .withIndex("by_team_status", (q) => q.eq("teamId", teamId).eq("status", state.name))
        .collect(),
    })),
  );
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ─── Workspace Overview ──────────────────────────────────────────────────────

/**
 * Get a comprehensive workspace summary for the AI agent.
 * Returns teams, projects, cycles, labels, and high-level stats.
 */
export const getWorkspaceOverview = internalQuery({
  args: readerArgs,
  handler: async (ctx, args) => {
    const reader = await readerOf(ctx, args);
    const { workspace, user, role } = reader;

    const teamsWithStats = await Promise.all(
      (await reader.teams()).map(async (team) => {
        const members = await ctx.db
          .query("teamMembers")
          .withIndex("by_team", (q) => q.eq("teamId", team._id))
          .collect();

        const openIssuesByStatus: Record<string, number> = {};
        for (const { state, issues } of await issuesByState(ctx, team._id, isOpen)) {
          let count = 0;
          for (const issue of issues) if (await reader.issueIsVisible(issue)) count += 1;
          openIssuesByStatus[state.name] = count;
        }

        return {
          name: team.name,
          identifier: team.identifier,
          memberCount: members.length,
          openIssuesByStatus,
        };
      }),
    );

    const projects = await reader.projects();
    const projectSummaries = await Promise.all(
      projects.map(async (project) => {
        const milestones = await ctx.db
          .query("milestones")
          .withIndex("by_project", (q) => q.eq("projectId", project._id))
          .collect();

        const lead = project.leadId ? await ctx.db.get(project.leadId) : null;

        return {
          name: project.name,
          description: project.description,
          status: project.status,
          lead: lead?.name ?? null,
          milestones: milestones.map((m) => ({
            name: m.name,
            targetDate: m.targetDate,
          })),
        };
      }),
    );

    // Cycles
    const cycles = await ctx.db
      .query("cycles")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Labels
    const labels = await ctx.db
      .query("labels")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Members
    const memberRows = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId),
      )
      .collect();

    // Connected repos
    const repos = await ctx.db
      .query("githubRepositories")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId),
      )
      .collect();

    // Documents
    const documents = await ctx.db
      .query("documents")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId),
      )
      .collect();

    return {
      workspace: { name: workspace.name, slug: workspace.slug },
      you: { name: user.name, role },
      teams: teamsWithStats,
      projects: projectSummaries,
      cycles: cycles.map((c) => ({
        name: c.name,
        status: c.status,
        startDate: c.startDate,
        endDate: c.endDate,
      })),
      labels: labels.map((l) => ({ name: l.name, color: l.color })),
      memberCount: memberRows.length,
      // The code is for members: `githubRepositories.list` refuses viewers too.
      connectedRepos: role === "viewer" ? [] : repos.map((r) => ({
        fullName: r.fullName,
        defaultBranch: r.defaultBranch,
        language: r.language,
      })),
      documentCount: documents.length,
    };
  },
});

// ─── Issue Search ────────────────────────────────────────────────────────────

/** How many title matches a search goes through, best first. The index itself stops at 1,024. */
const TITLE_MATCHES = 500;

/**
 * Find issues, newest first, or best match first when there are words to match.
 * Without words or a status it looks through the open ones only.
 */
export const searchIssues = internalQuery({
  args: {
    ...readerArgs,
    query: v.optional(v.string()),
    /** "me", or part of a person's name. */
    whoHasIt: v.optional(v.string()),
    status: v.optional(v.string()),
    priority: v.optional(v.string()),
    project: v.optional(v.string()),
    overdue: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const reader = await readerOf(ctx, args);
    const { query: words, status, whoHasIt } = args;

    let note: string | undefined;
    let candidates: Doc<"issues">[];
    if (words?.trim()) {
      candidates = await ctx.db
        .query("issues")
        .withSearchIndex("search_title", (q) => q.search("title", words).eq("workspaceId", args.workspaceId))
        .take(TITLE_MATCHES);
      if (candidates.length === TITLE_MATCHES) note = `Only the ${TITLE_MATCHES} best title matches were looked at, so there can be more`;
      if (status) candidates = candidates.filter((i) => same(i.status, status));
    } else {
      const wanted = status ? (state: Doc<"workflowStates">) => same(state.name, status) : isOpen;
      const found = await Promise.all((await reader.teams()).map((team) => issuesByState(ctx, team._id, wanted)));
      candidates = found.flat().flatMap((s) => s.issues);
      candidates.sort((a, b) => b._creationTime - a._creationTime);
    }

    const { project } = args;
    if (project) {
      const ids = new Set<string>((await reader.projects()).filter((p) => same(p.name, project)).map((p) => p._id));
      candidates = candidates.filter((i) => i.projectId && ids.has(i.projectId));
    }
    if (args.priority) candidates = candidates.filter((i) => i.priority === args.priority);

    const stateOf = await workflowStateLookup(ctx, candidates);
    // A due date is the start of its day somewhere, so it has passed a day later.
    const dayAgo = Date.now() - 86_400_000;
    if (args.overdue) {
      candidates = candidates.filter((i) => {
        const state = stateOf(i);
        return i.dueDate !== undefined && i.dueDate < dayAgo && (!state || isOpen(state));
      });
    }

    const names = new Map<Id<"users">, string>([[reader.user._id, reader.user.name]]);
    const nameOf = async (id: Id<"users">) => {
      if (!names.has(id)) names.set(id, (await ctx.db.get(id))?.name ?? "Unknown");
      return names.get(id)!;
    };

    const issues = [];
    let count = 0;
    for (const issue of candidates) {
      if (!(await reader.issueIsVisible(issue))) continue;
      const holder = holderOf(issue, stateOf(issue));
      const name = holder && (await nameOf(holder.userId));
      if (whoHasIt) {
        const has = same(whoHasIt, "me")
          ? holder?.userId === reader.user._id
          : name?.toLowerCase().includes(whoHasIt.trim().toLowerCase());
        if (!has) continue;
      }
      count += 1;
      if (issues.length === 25) continue;
      issues.push({
        identifier: issue.identifier,
        title: issue.title,
        status: issue.status,
        whoHasIt: name,
        priority: issue.priority,
        type: issue.type ?? "story",
        dueDate: issue.dueDate && new Date(issue.dueDate).toISOString().slice(0, 10),
        teamName: (await ctx.db.get(issue.teamId))?.name ?? "Unknown",
      });
    }
    return { count, issues, note };
  },
});

// ─── Issue Details ───────────────────────────────────────────────────────────

/**
 * Get comprehensive details for a specific issue.
 * Used when the AI needs to deep-dive on a particular issue.
 */
export const getIssueByIdentifier = internalQuery({
  args: { ...readerArgs, identifier: v.string() },
  handler: async (ctx, args) => {
    const reader = await readerOf(ctx, args);
    const issue = await issueByIdentifier(ctx, args.workspaceId, args.identifier);
    // Hidden reads the same as missing.
    if (!issue || !(await reader.issueIsVisible(issue))) return null;

    const team = await ctx.db.get(issue.teamId);
    if (!team) return null;

    // Labels
    const issueLabelRows = await ctx.db
      .query("issueLabels")
      .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
      .collect();
    const labels = (
      await Promise.all(issueLabelRows.map((il) => ctx.db.get(il.labelId)))
    ).filter(Boolean);

    // Assignees
    async function resolveUserName(userId: Id<"users"> | undefined) {
      if (!userId) return null;
      const u = await ctx.db.get(userId);
      return u ? u.name : null;
    }
    const [productLead, designer, developer, qa] = await Promise.all([
      resolveUserName(issue.productLeadId ?? issue.assigneeId),
      resolveUserName(issue.designerId),
      resolveUserName(issue.developerId),
      resolveUserName(issue.qaId),
    ]);

    // Comments
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
      .collect();
    const commentsWithAuthor = await Promise.all(
      comments.map(async (c) => {
        const author = await ctx.db.get(c.authorId);
        return {
          body: c.body,
          author: author?.name ?? "Unknown",
          createdAt: c._creationTime,
        };
      }),
    );

    // Checklists
    const checklists = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
      .collect();

    // Sub-issues
    const subIssues = await ctx.db
      .query("issues")
      .withIndex("by_parent", (q) => q.eq("parentIssueId", issue._id))
      .collect();
    const subIssueSummaries = [];
    for (const si of subIssues) {
      if (await reader.issueIsVisible(si)) {
        subIssueSummaries.push({ identifier: si.identifier, title: si.title, status: si.status });
      }
    }
    const holder = holderOf(issue, (await workflowStateLookup(ctx, [issue]))(issue));

    // Project & milestone
    let project = null;
    let milestone = null;
    if (issue.projectId) {
      const p = await ctx.db.get(issue.projectId);
      if (p) project = { name: p.name, description: p.description, status: p.status };
    }
    if (issue.milestoneId) {
      const m = await ctx.db.get(issue.milestoneId);
      if (m) milestone = { name: m.name, targetDate: m.targetDate };
    }

    return {
      identifier: issue.identifier,
      title: issue.title,
      description: issue.description,
      status: issue.status,
      priority: issue.priority,
      type: issue.type ?? "story",
      team: team.name,
      whoHasIt: await resolveUserName(holder?.userId),
      assignees: { productLead, designer, developer, qa },
      labels: labels.map((l) => l!.name),
      comments: commentsWithAuthor,
      checklists: checklists.map((c) => ({
        name: c.name,
        items: c.items.map((i) => ({ text: i.text, completed: i.completed })),
      })),
      subIssues: subIssueSummaries,
      project,
      milestone,
      createdAt: issue._creationTime,
      dueDate: issue.dueDate,
      estimate: issue.estimate,
    };
  },
});

// ─── Project Details ─────────────────────────────────────────────────────────

/**
 * Get detailed project information by name.
 */
export const getProjectByName = internalQuery({
  args: { ...readerArgs, projectName: v.string() },
  handler: async (ctx, args) => {
    const reader = await readerOf(ctx, args);
    const project = (await reader.projects()).find((p) => same(p.name, args.projectName));
    if (!project) return null;

    // Lead
    const lead = project.leadId ? await ctx.db.get(project.leadId) : null;

    // Milestones
    const milestones = await ctx.db
      .query("milestones")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect();

    // Issues in this project
    const issues = await ctx.db
      .query("issues")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .collect();

    const statusCounts: Record<string, number> = {};
    const priorityCounts: Record<string, number> = {};
    let issueCount = 0;
    for (const issue of issues) {
      if (!(await reader.issueIsVisible(issue))) continue;
      issueCount += 1;
      statusCounts[issue.status] = (statusCounts[issue.status] || 0) + 1;
      priorityCounts[issue.priority] =
        (priorityCounts[issue.priority] || 0) + 1;
    }

    return {
      name: project.name,
      description: project.description,
      status: project.status,
      lead: lead?.name ?? null,
      startDate: project.startDate,
      targetDate: project.targetDate,
      milestones: milestones.map((m) => ({
        name: m.name,
        targetDate: m.targetDate,
      })),
      issueCount,
      statusBreakdown: statusCounts,
      priorityBreakdown: priorityCounts,
    };
  },
});
