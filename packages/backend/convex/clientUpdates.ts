import { v, ConvexError } from "convex/values";
import {
  query,
  mutation,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { isStaff } from "./lib/platformRoles";

// ─── List updates for a project (staff only) ─────────────────────────

export const list = query({
  args: {
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", identity.email!))
      .unique();

    if (
      !user ||
      !isStaff(user.platformRole)
    ) {
      return [];
    }

    const updates = await ctx.db
      .query("clientUpdates")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();

    const enriched = await Promise.all(
      updates.map(async (update) => {
        const generator = await ctx.db.get(update.generatedById);
        return {
          ...update,
          generatedBy: generator
            ? {
                name: generator.name,
                email: generator.email,
                avatarUrl: generator.avatarUrl,
              }
            : null,
        };
      })
    );

    return enriched;
  },
});

// ─── Generate a new update (triggers async action) ───────────────────────────

export const generate = mutation({
  args: {
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Not authenticated");

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", identity.email!))
      .unique();

    if (
      !user ||
      !isStaff(user.platformRole)
    ) {
      throw new ConvexError("Access denied: requires staff role");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project || project.workspaceId !== args.workspaceId) {
      throw new ConvexError("Project not found");
    }

    await ctx.scheduler.runAfter(
      0,
      internal.clientUpdateGenerator.generateUpdateAction,
      {
        projectId: args.projectId,
        workspaceId: args.workspaceId,
        generatedById: user._id,
      }
    );
  },
});

// ─── Save generated update (called by internal action) ───────────────────────

export const saveUpdate = internalMutation({
  args: {
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
    generatedById: v.id("users"),
    content: v.string(),
    periodStart: v.number(),
    periodEnd: v.number(),
    issueStats: v.object({
      completed: v.number(),
      created: v.number(),
      inProgress: v.number(),
      blockers: v.number(),
    }),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("clientUpdates", args);
  },
});

// ─── Internal queries for the generator action ───────────────────────────────

export const getProjectData = internalQuery({
  args: {
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || project.workspaceId !== args.workspaceId) return null;

    const issues = await ctx.db
      .query("issues")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    const workflowStates = await ctx.db
      .query("workflowStates")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId)
      )
      .collect();

    const completedStates = new Set(
      workflowStates
        .filter((ws) => ws.type === "completed" || ws.type === "cancelled")
        .map((ws) => ws.name)
    );

    return {
      name: project.name,
      status: project.status,
      description: project.description,
      createdAt: project._creationTime,
      totalIssues: issues.length,
      completedIssues: issues.filter((i) => completedStates.has(i.status))
        .length,
    };
  },
});

export const getLatestUpdate = internalQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("clientUpdates")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .first();
  },
});

export const getDiffData = internalQuery({
  args: {
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
    since: v.number(),
  },
  handler: async (ctx, args) => {
    const issues = await ctx.db
      .query("issues")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    const issueIds = new Set(issues.map((i) => i._id));

    const workflowStates = await ctx.db
      .query("workflowStates")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId)
      )
      .collect();

    const completedStates = new Set(
      workflowStates
        .filter((ws) => ws.type === "completed")
        .map((ws) => ws.name)
    );

    const allActivities = await ctx.db
      .query("activities")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId)
      )
      .collect();

    const recentActivities = allActivities.filter(
      (a) => a._creationTime > args.since && issueIds.has(a.issueId)
    );

    // Get team data for identifiers
    const teamIds = [...new Set(issues.map((i) => i.teamId))];
    const teams = await Promise.all(teamIds.map((id) => ctx.db.get(id)));
    const teamMap = new Map(
      teams
        .filter((t): t is NonNullable<typeof t> => t !== null)
        .map((t) => [t._id.toString(), t])
    );

    const getIdentifier = (issue: (typeof issues)[number]) => {
      const team = teamMap.get(issue.teamId.toString());
      return team ? issue.identifier : `#${issue.number}`;
    };

    const completed: { identifier: string; title: string; type?: string }[] =
      [];
    const created: {
      identifier: string;
      title: string;
      priority: string;
    }[] = [];
    const statusChanges: {
      identifier: string;
      title: string;
      from: string;
      to: string;
    }[] = [];
    const inProgress: { identifier: string; title: string }[] = [];
    const blockers: {
      identifier: string;
      title: string;
      priority: string;
    }[] = [];

    // Issues created since last update
    for (const issue of issues) {
      if (issue._creationTime > args.since) {
        created.push({
          identifier: getIdentifier(issue),
          title: issue.title,
          priority: issue.priority,
        });
      }
    }

    // Status changes from activities
    for (const activity of recentActivities) {
      if (
        activity.type === "updated" &&
        activity.field === "status" &&
        activity.newValue
      ) {
        const issue = issues.find((i) => i._id === activity.issueId);
        if (issue) {
          if (completedStates.has(activity.newValue)) {
            completed.push({
              identifier: getIdentifier(issue),
              title: issue.title,
              type: issue.type,
            });
          } else {
            statusChanges.push({
              identifier: getIdentifier(issue),
              title: issue.title,
              from: activity.oldValue ?? "Unknown",
              to: activity.newValue,
            });
          }
        }
      }
    }

    // Current in-progress issues (type "started")
    const startedStates = new Set(
      workflowStates
        .filter((ws) => ws.type === "started")
        .map((ws) => ws.name)
    );

    for (const issue of issues) {
      if (startedStates.has(issue.status)) {
        inProgress.push({
          identifier: getIdentifier(issue),
          title: issue.title,
        });
      }
    }

    // Blockers: urgent/high priority not completed, no recent status movement
    const recentlyMovedIds = new Set(
      recentActivities
        .filter((a) => a.type === "updated" && a.field === "status")
        .map((a) => a.issueId.toString())
    );

    for (const issue of issues) {
      if (
        (issue.priority === "urgent" || issue.priority === "high") &&
        !completedStates.has(issue.status) &&
        !recentlyMovedIds.has(issue._id.toString())
      ) {
        blockers.push({
          identifier: getIdentifier(issue),
          title: issue.title,
          priority: issue.priority,
        });
      }
    }

    return { completed, created, statusChanges, inProgress, blockers };
  },
});
