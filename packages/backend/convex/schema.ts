import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { roleValidator } from "./lib/roles";
import { platformRoleValidator } from "./lib/platformRoles";
import { extensionTables } from "./extensions/tables";

export default defineSchema({
  // ─── 1. Users ──────────────────────────────────────────────────────
  users: defineTable({
    name: v.string(),
    email: v.string(),
    avatarUrl: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    platformRole: platformRoleValidator,
    discordUserId: v.optional(v.string()),
    // Workspaces whose pushes this person silenced on all their phones; the Inbox still fills.
    mutedWorkspaceIds: v.optional(v.array(v.id("workspaces"))),
  })
    .index("by_email", ["email"])
    .index("by_platformRole", ["platformRole"]),

  // ─── 2. Workspaces ────────────────────────────────────────────────
  workspaces: defineTable({
    name: v.string(),
    slug: v.string(),
    logo: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    ownerId: v.id("users"),
    driveFolderId: v.optional(v.string()),
    isArchived: v.optional(v.boolean()),
    // Private workspace: a superadmin kept it off the cross-workspace
    // dashboard. Only superadmins and its own members see it there.
    hiddenFromDashboard: v.optional(v.boolean()),
    // Opens the identifier of every issue created here (ACME-142). Unique
    // across all workspaces, and fixed once the workspace has its first issue —
    // published identifiers live in chat history and git branch names.
    prefix: v.optional(v.string()),
    // Issue numbers run per workspace, not per team, so an issue keeps its
    // number when it moves between teams.
    issueCounter: v.optional(v.number()),
  })
    .index("by_slug", ["slug"])
    .index("by_owner", ["ownerId"])
    .index("by_prefix", ["prefix"]),

  // ─── 3. Workspace Members ─────────────────────────────────────────
  workspaceMembers: defineTable({
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    role: v.union(
      v.literal("owner"),
      v.literal("admin"),
      v.literal("member"),
      v.literal("viewer"),
    ),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_user", ["userId"])
    .index("by_workspace_user", ["workspaceId", "userId"]),

  // ─── 4. Teams ─────────────────────────────────────────────────────
  teams: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    identifier: v.string(),
    isPrivate: v.boolean(),
    issueCounter: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_identifier", ["workspaceId", "identifier"]),

  // ─── 5. Team Members ──────────────────────────────────────────────
  teamMembers: defineTable({
    teamId: v.id("teams"),
    userId: v.id("users"),
  })
    .index("by_team", ["teamId"])
    .index("by_user", ["userId"])
    .index("by_team_user", ["teamId", "userId"]),

  // ─── 6. Workflow States ───────────────────────────────────────────
  workflowStates: defineTable({
    teamId: v.id("teams"),
    workspaceId: v.id("workspaces"),
    name: v.string(),
    // What it was called before, for reading an issue's history (lib/pastStates.ts).
    formerNames: v.optional(v.array(v.object({ name: v.string(), until: v.number() }))),
    color: v.string(),
    type: v.union(
      v.literal("unstarted"),
      v.literal("started"),
      v.literal("completed"),
      v.literal("cancelled"),
    ),
    position: v.number(),
    isDefault: v.boolean(),
    // Who has an issue while it is in this state (lib/roles.ts holderOf). Absent: nobody.
    role: v.optional(roleValidator),
  })
    .index("by_team", ["teamId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 7. Labels ────────────────────────────────────────────────────
  labels: defineTable({
    workspaceId: v.id("workspaces"),
    teamId: v.optional(v.id("teams")),
    name: v.string(),
    color: v.string(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_team", ["teamId"]),

  // ─── 8. Projects ──────────────────────────────────────────────────
  projects: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    status: v.union(
      v.literal("planned"),
      v.literal("in_progress"),
      v.literal("paused"),
      v.literal("completed"),
      v.literal("cancelled"),
    ),
    leadId: v.optional(v.id("users")),
    startDate: v.optional(v.number()),
    targetDate: v.optional(v.number()),
    isPrivate: v.boolean(),
    isArchived: v.optional(v.boolean()),
    updatedAt: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_status", ["workspaceId", "status"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["workspaceId"],
    }),

  // ─── 9. Milestones ────────────────────────────────────────────────
  milestones: defineTable({
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
    name: v.string(),
    targetDate: v.optional(v.number()),
    sortOrder: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── Project Updates ──────────────────────────────────────────────
  /** What someone wrote about how a project is going, as Markdown. The generated ones are clientUpdates. */
  projectUpdates: defineTable({
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
    authorId: v.id("users"),
    body: v.string(),
  })
    .index("by_project", ["projectId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 10. Cycles ───────────────────────────────────────────────────
  cycles: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    status: v.union(v.literal("draft"), v.literal("active"), v.literal("completed")),
    startDate: v.number(),
    endDate: v.number(),
    completedAt: v.optional(v.number()),
    creatorId: v.id("users"),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_status", ["workspaceId", "status"]),

  // ─── Issue Templates ──────────────────────────────────────────
  issueTemplates: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    type: v.optional(
      v.union(
        v.literal("story"),
        v.literal("bug"),
        v.literal("enhancement"),
        v.literal("task"),
      ),
    ),
    priority: v.optional(
      v.union(
        v.literal("urgent"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low"),
        v.literal("none"),
      ),
    ),
    labelIds: v.optional(v.array(v.id("labels"))),
    productLeadId: v.optional(v.id("users")),
    designerId: v.optional(v.id("users")),
    developerId: v.optional(v.id("users")),
    qaId: v.optional(v.id("users")),
    checklistItems: v.optional(
      v.array(
        v.object({
          name: v.string(),
          items: v.array(v.string()),
        }),
      ),
    ),
    creatorId: v.id("users"),
    sortOrder: v.number(),
  })
    .index("by_workspace", ["workspaceId"]),

  // ─── Views (Saved Filters) ──────────────────────────────────────
  views: defineTable({
    workspaceId: v.id("workspaces"),
    teamId: v.optional(v.id("teams")),
    creatorId: v.id("users"),
    name: v.string(),
    description: v.optional(v.string()),
    color: v.string(),
    // Must stay in step with filtersValidator in views.ts and FilterState in
    // the web app. It did not: the form sends every filter key it knows about,
    // so once `type` and `dueDate` existed there, saving any view failed
    // outright on the strict object validator.
    filters: v.object({
      status: v.array(v.string()),
      priority: v.array(v.string()),
      assigneeId: v.array(v.string()),
      labelId: v.array(v.string()),
      type: v.optional(v.array(v.string())),
      dueDate: v.optional(v.array(v.string())),
      milestoneId: v.optional(v.array(v.string())),
      projectId: v.optional(v.array(v.string())),
      mentionedId: v.optional(v.array(v.string())),
    }),
    groupBy: v.union(
      v.literal("status"),
      v.literal("priority"),
      v.literal("assignee"),
      v.literal("milestone"),
      v.literal("none"),
    ),
    sortBy: v.union(
      v.literal("priority"),
      v.literal("dueDate"),
      v.literal("created"),
      v.literal("updated"),
    ),
    isShared: v.boolean(),
    sortOrder: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_creator", ["workspaceId", "creatorId"]),

  // ─── 11. Issues ───────────────────────────────────────────────────
  issues: defineTable({
    workspaceId: v.id("workspaces"),
    teamId: v.id("teams"),
    projectId: v.optional(v.id("projects")),
    milestoneId: v.optional(v.id("milestones")),
    number: v.number(),
    // The issue's permanent name. Frozen at creation and never reassigned, so
    // it survives a move between teams. Two shapes coexist: issues created
    // before workspace prefixes carry a team-derived legacy identifier
    // ("QA-13"), which names the team they were created in, not the team they
    // are in now.
    identifier: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    // Dynamic per team — validated against workflowStates.name at the mutation layer
    status: v.string(),
    updatedAt: v.optional(v.number()),
    priority: v.union(
      v.literal("urgent"),
      v.literal("high"),
      v.literal("medium"),
      v.literal("low"),
      v.literal("none"),
    ),
    // Issue type: story (default), bug, enhancement, or task
    type: v.optional(
      v.union(
        v.literal("story"),
        v.literal("bug"),
        v.literal("enhancement"),
        v.literal("task"),
      ),
    ),
    // Role-based assignees (all optional, single person each)
    assigneeId: v.optional(v.id("users")), // deprecated, kept for backward compat
    productLeadId: v.optional(v.id("users")),
    designerId: v.optional(v.id("users")),
    developerId: v.optional(v.id("users")),
    qaId: v.optional(v.id("users")),
    parentIssueId: v.optional(v.id("issues")),
    dueDate: v.optional(v.number()),
    startDate: v.optional(v.number()),
    estimate: v.optional(v.number()),
    cycleId: v.optional(v.id("cycles")),
    agentThreadId: v.optional(v.string()), // lib/chatThread.ts
    isArchived: v.optional(v.boolean()),
    sortOrder: v.number(),
    creatorId: v.id("users"),
    // Who the newest comment tags, i.e. who the issue is waiting on, and how
    // many comments there are. Both kept in step by syncCommentFields on every
    // comment write.
    lastCommentMentionIds: v.optional(v.array(v.id("users"))),
    commentCount: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_team", ["teamId"])
    .index("by_team_status", ["teamId", "status"])
    .index("by_project", ["projectId"])
    .index("by_assignee", ["assigneeId"])
    // One per Role, so issues.listMine reads only the caller's issues.
    .index("by_productLead_workspace", ["productLeadId", "workspaceId"])
    .index("by_designer_workspace", ["designerId", "workspaceId"])
    .index("by_developer_workspace", ["developerId", "workspaceId"])
    .index("by_qa_workspace", ["qaId", "workspaceId"])
    .index("by_milestone", ["milestoneId"])
    .index("by_parent", ["parentIssueId"])
    .index("by_team_number", ["teamId", "number"])
    // Resolving a legacy identifier still needs the workspace, because
    // "DEV-13" exists in every workspace that has a DEV team. New identifiers
    // are globally unique and resolve through by_identifier alone.
    .index("by_workspace_identifier", ["workspaceId", "identifier"])
    .index("by_identifier", ["identifier"])
    .index("by_cycle", ["cycleId"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["workspaceId"],
    }),

  // ─── 11. Issue Relations ──────────────────────────────────────────
  issueRelations: defineTable({
    issueId: v.id("issues"),
    relatedIssueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    type: v.union(
      v.literal("blocks"),
      v.literal("blocked_by"),
      v.literal("related"),
      v.literal("duplicate"),
    ),
  })
    .index("by_issue", ["issueId"])
    .index("by_related", ["relatedIssueId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 12. Issue Labels ─────────────────────────────────────────────
  issueLabels: defineTable({
    issueId: v.id("issues"),
    labelId: v.id("labels"),
    workspaceId: v.id("workspaces"),
  })
    .index("by_issue", ["issueId"])
    .index("by_label", ["labelId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 13. Comments ─────────────────────────────────────────────────
  comments: defineTable({
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    authorId: v.id("users"),
    body: v.string(),
    parentCommentId: v.optional(v.id("comments")),
    updatedAt: v.optional(v.number()),
  })
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"])
    .searchIndex("search_body", {
      searchField: "body",
      filterFields: ["workspaceId"],
    }),

  // ─── 14. Activities ───────────────────────────────────────────────
  activities: defineTable({
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    actorId: v.id("users"),
    type: v.union(
      v.literal("created"),
      v.literal("updated"),
      v.literal("commented"),
      v.literal("relation_added"),
      v.literal("relation_removed"),
      v.literal("moved"),
    ),
    field: v.optional(v.string()),
    oldValue: v.optional(v.string()),
    newValue: v.optional(v.string()),
    // The Team a "moved" issue left. Older moves have only its name, in oldValue.
    fromTeamId: v.optional(v.id("teams")),
  })
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 15. Notifications ────────────────────────────────────────────
  notifications: defineTable({
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    type: v.union(
      v.literal("assigned"),
      v.literal("mentioned"),
      v.literal("subscribed"),
      v.literal("commented"),
    ),
    issueId: v.optional(v.id("issues")),
    actorId: v.id("users"),
    read: v.boolean(),
    data: v.optional(v.any()),
  })
    .index("by_user", ["userId"])
    .index("by_user_read", ["userId", "read"])
    .index("by_user_workspace", ["userId", "workspaceId"])
    .index("by_user_workspace_read", ["userId", "workspaceId", "read"])
    .index("by_user_issue_read", ["userId", "issueId", "read"])
    // A comment's notifications, found by issue when the comment is deleted.
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 16. Issue Subscriptions ──────────────────────────────────────
  issueSubscriptions: defineTable({
    issueId: v.id("issues"),
    userId: v.id("users"),
  })
    .index("by_issue", ["issueId"])
    .index("by_user", ["userId"])
    .index("by_issue_user", ["issueId", "userId"]),

  // ─── 16b. Push tokens: one Expo push token per phone ──
  pushTokens: defineTable({
    userId: v.id("users"),
    token: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android")),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_token", ["token"]),

  // ─── 17. API Keys ─────────────────────────────────────────────────
  apiKeys: defineTable({
    workspaceId: v.optional(v.id("workspaces")),
    name: v.string(),
    keyHash: v.string(),
    keyPrefix: v.string(),
    scopes: v.array(v.string()),
    createdById: v.id("users"),
    lastUsedAt: v.optional(v.number()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_key_hash", ["keyHash"]),

  // ─── 19. Invitations ────────────────────────────────────────────
  invitations: defineTable({
    workspaceId: v.id("workspaces"),
    email: v.optional(v.string()),
    role: v.union(
      v.literal("admin"),
      v.literal("member"),
      v.literal("viewer"),
    ),
    token: v.string(),
    expiresAt: v.number(),
    createdBy: v.id("users"),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("expired"),
      v.literal("revoked"),
    ),
    teamIds: v.optional(v.array(v.id("teams"))),
    projectIds: v.optional(v.array(v.id("projects"))),
  })
    .index("by_token", ["token"])
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_status", ["workspaceId", "status"]),

  // ─── 20. Project Members ────────────────────────────────────────
  projectMembers: defineTable({
    projectId: v.id("projects"),
    userId: v.id("users"),
  })
    .index("by_project", ["projectId"])
    .index("by_user", ["userId"])
    .index("by_project_user", ["projectId", "userId"]),

  // ─── 21. Document Folders ──────────────────────────────────────
  documentFolders: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    driveId: v.string(),
    createdBy: v.id("users"),
  })
    .index("by_workspace", ["workspaceId"]),

  // ─── 22. Documents ─────────────────────────────────────────────
  documents: defineTable({
    workspaceId: v.id("workspaces"),
    folderId: v.optional(v.id("documentFolders")),
    name: v.string(),
    mimeType: v.string(),
    driveId: v.string(),
    driveUrl: v.string(),
    size: v.optional(v.number()),
    createdBy: v.id("users"),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_folder", ["folderId"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["workspaceId"],
    }),

  // ─── 23. Checklists (Acceptance Criteria / Test Cases) ────────
  checklists: defineTable({
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    name: v.string(),
    items: v.array(
      v.object({
        id: v.string(),
        text: v.string(),
        completed: v.boolean(),
      }),
    ),
    sortOrder: v.number(),
  })
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 24. Attachments ─────────────────────────────────────────
  attachments: defineTable({
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    type: v.union(
      v.literal("file"),
      v.literal("image"),
      // Played inline rather than listed; see docs/adr/0002.
      v.literal("video"),
      v.literal("link"),
    ),
    name: v.string(),
    storageId: v.optional(v.id("_storage")),
    url: v.optional(v.string()),
    mimeType: v.optional(v.string()),
    size: v.optional(v.number()),
    createdBy: v.id("users"),
  })
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 25. GitHub Tokens ──────────────────────────────────────────
  githubTokens: defineTable({
    workspaceId: v.id("workspaces"),
    token: v.string(),
    tokenPrefix: v.string(),
    ownerLogin: v.string(),
    avatarUrl: v.optional(v.string()),
    addedBy: v.id("users"),
    addedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"]),

  // ─── Slack Tokens ───────────────────────────────────────────────
  // One per workspace: the Slack workspace its people talk in. The MCP fetches
  // Slack files shared there with it, so one workspace's Slack never reaches another's issues.
  slackTokens: defineTable({
    workspaceId: v.id("workspaces"),
    token: v.string(),
    tokenPrefix: v.string(),
    teamId: v.string(),
    teamName: v.string(),
    addedBy: v.id("users"),
    addedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"]),

  // ─── 26. GitHub Repositories ────────────────────────────────────
  githubRepositories: defineTable({
    workspaceId: v.id("workspaces"),
    githubId: v.number(),
    owner: v.string(),
    name: v.string(),
    fullName: v.string(),
    defaultBranch: v.string(),
    description: v.optional(v.string()),
    isPrivate: v.boolean(),
    url: v.string(),
    language: v.optional(v.string()),
    addedBy: v.id("users"),
    addedAt: v.number(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_github_id", ["workspaceId", "githubId"]),

  // ─── 27. Environments ──────────────────────────────────────────────────
  environments: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    url: v.string(),
    variables: v.array(
      v.object({
        key: v.string(),
        value: v.string(),
      }),
    ),
    createdBy: v.id("users"),
    sortOrder: v.number(),
  })
    .index("by_workspace", ["workspaceId"]),

  // ─── 28. Test Runs ─────────────────────────────────────────────────────
  testRuns: defineTable({
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    environmentId: v.id("environments"),
    environmentUrl: v.string(),
    environmentName: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("running"),
      v.literal("passed"),
      v.literal("failed"),
      v.literal("errored"),
    ),
    triggerTaskId: v.optional(v.string()),
    triggeredBy: v.id("users"),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    totalSteps: v.number(),
    passedSteps: v.number(),
    failedSteps: v.number(),
    recordingStorageId: v.optional(v.id("_storage")),
    summary: v.optional(v.string()),
  })
    .index("by_issue", ["issueId"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 29. Test Run Steps ────────────────────────────────────────────────
  testRunSteps: defineTable({
    testRunId: v.id("testRuns"),
    checklistItemId: v.optional(v.string()),
    stepIndex: v.number(),
    status: v.union(
      v.literal("pending"),
      v.literal("running"),
      v.literal("passed"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    instruction: v.string(),
    actions: v.optional(
      v.array(
        v.object({
          description: v.string(),
          timestamp: v.number(),
        }),
      ),
    ),
    errorMessage: v.optional(v.string()),
    screenshotStorageId: v.optional(v.id("_storage")),
    durationMs: v.optional(v.number()),
    visualDiff: v.optional(
      v.object({
        score: v.number(),
        diffImageStorageId: v.id("_storage"),
        referenceImageStorageId: v.id("_storage"),
      }),
    ),
  })
    .index("by_test_run", ["testRunId"]),

  // ─── 32. Cycle Snapshots (Burndown) ─────────────────────────────────
  cycleSnapshots: defineTable({
    cycleId: v.id("cycles"),
    workspaceId: v.id("workspaces"),
    date: v.string(), // "YYYY-MM-DD"
    totalIssues: v.number(),
    completedIssues: v.number(),
    cancelledIssues: v.number(),
    remainingIssues: v.number(),
  })
    .index("by_cycle", ["cycleId"])
    .index("by_cycle_date", ["cycleId", "date"])
    .index("by_workspace", ["workspaceId"]),

  // ─── 33. Chat Threads (Workspace AI Chat) ─────────────────────────
  chatThreads: defineTable({
    threadId: v.string(),
    workspaceId: v.id("workspaces"),
    userId: v.id("users"),
    title: v.string(),
  })
    .index("by_workspace_user", ["workspaceId", "userId"])
    .index("by_thread", ["threadId"]),

  // ─── 34. Client Updates (AI-generated project updates) ─────────────
  clientUpdates: defineTable({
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
  })
    .index("by_project", ["projectId"])
    .index("by_workspace", ["workspaceId"]),

  // One-time links where a person drops files to post on an issue as a
  // comment by the link's creator (MCP create_upload_link). Token stored hashed.
  uploadLinks: defineTable({
    tokenHash: v.string(),
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    createdBy: v.id("users"),
    comment: v.optional(v.string()),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
  }).index("by_tokenHash", ["tokenHash"]),

  ...extensionTables,
});
