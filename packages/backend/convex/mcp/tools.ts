/**
 * MCP Tool definitions for AI agents.
 *
 * Each tool specifies its name, description, and input schema (JSON Schema).
 * All workspace-scoped tools accept an optional workspace_id parameter.
 * For workspace-scoped API keys, it defaults to the key's workspace.
 * For account-level API keys, workspace_id is required.
 */

import { EXTENSION_TOOLS } from "../extensions/mcp";

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

const WORKSPACE_ID_PROP = {
  type: "string",
  description:
    "Target workspace (ID, slug, or name). Required for account-level API keys. Optional for workspace-scoped keys (defaults to the key's workspace). Use list_workspaces to discover available workspaces.",
};

export const MCP_TOOLS: McpToolDefinition[] = [
  // ─── Workspaces ────────────────────────────────────────────────────────────────

  {
    name: "list_workspaces",
    description:
      "List the key’s workspace, or the user’s workspace memberships for account keys and OAuth. Use this to discover workspace IDs for other tools.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },

  // ─── Issues ──────────────────────────────────────────────────────────────────

  {
    name: "list_issues",
    description:
      "List issues in a workspace, optionally filtered by team, project, cycle, assignee, person tagged in the last comment, status, or priority. Returns issue ID, title, identifier, status, priority, and a short description_excerpt — use get_issue or get_issue_context for the full description.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        team_id: { type: "string", description: "Filter by team ID" },
        project_id: { type: "string", description: "Filter by project ID" },
        cycle_id: {
          type: "string",
          description: "Filter by cycle ID (use list_cycles to discover)",
        },
        assigned_user_id: {
          type: "string",
          description:
            "Filter to issues where this user holds any role (product lead, designer, developer, QA, or legacy assignee)",
        },
        mentioned_user_id: {
          type: "string",
          description:
            "Filter to issues whose newest comment @mentions this user, i.e. issues waiting on them",
        },
        status: {
          type: "string",
          description:
            "Filter by status name (e.g. 'Backlog', 'In Progress', 'Done')",
        },
        priority: {
          type: "string",
          description:
            "Filter by priority level: urgent, high, medium, low, or none",
        },
        limit: {
          type: "number",
          description: "Maximum number of issues to return (default: all)",
        },
      },
    },
  },
  {
    name: "get_issue",
    description:
      "Get detailed information about a single issue. Accepts either a Convex document ID or a human-readable identifier like 'QA-8'. When using an identifier, workspace_id is required for account-level API keys.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8', 'PROD-12')",
        },
        workspace_id: WORKSPACE_ID_PROP,
      },
      required: ["issue_id"],
    },
  },
  {
    name: "get_issue_context",
    description:
      "Get an issue with full agent context: fields + description, comments (oldest first), attachments with signed URLs, checklists, labels, and linked issues. Accepts a Convex document ID or identifier like 'QA-8'. When using an identifier, workspace_id is required for account-level API keys.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description: "The issue ID (Convex document ID) or identifier (e.g. 'QA-8')",
        },
        workspace_id: WORKSPACE_ID_PROP,
      },
      required: ["issue_id"],
    },
  },
  {
    name: "create_issue",
    description:
      "Create a new issue in a team. Requires team_id and title. Automatically assigns the next issue number, default workflow status, and sort order.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        team_id: {
          type: "string",
          description: "The team ID to create the issue in (required)",
        },
        title: {
          type: "string",
          description: "Issue title (required)",
        },
        description: {
          type: "string",
          description: "Issue description (plain text or HTML)",
        },
        priority: {
          type: "string",
          description:
            "Priority level: urgent, high, medium, low, or none (default: none)",
        },
        assignee_id: {
          type: "string",
          description:
            "Deprecated single-assignee field. Prefer the role fields below — those are what the UI displays.",
        },
        type: {
          type: "string",
          enum: ["story", "bug", "enhancement", "task"],
          description: "Issue type. Defaults to 'story'.",
        },
        product_lead_id: {
          type: "string",
          description: "User ID for the Product Lead role",
        },
        designer_id: {
          type: "string",
          description: "User ID for the Designer role",
        },
        developer_id: {
          type: "string",
          description: "User ID for the Developer role",
        },
        qa_id: {
          type: "string",
          description: "User ID for the QA role",
        },
        project_id: {
          type: "string",
          description: "Project ID to associate the issue with",
        },
        milestone_id: {
          type: "string",
          description: "Milestone ID within the issue's project (see get_project); a milestone of another project is refused",
        },
        parent_issue_id: {
          type: "string",
          description: "Parent issue's Convex document ID, to create a sub-issue",
        },
        cycle_id: {
          type: "string",
          description: "Cycle (sprint) to place the new issue in (use list_cycles)",
        },
        status: {
          type: "string",
          description:
            "Initial status; must be one of the team's workflow states (see get_team). Defaults to the team's default state.",
        },
        start_date: {
          type: "number",
          description: "Start date as Unix timestamp in milliseconds",
        },
        due_date: {
          type: "number",
          description: "Due date as Unix timestamp in milliseconds",
        },
        estimate: {
          type: "number",
          description: "Story point estimate",
        },
        label_ids: {
          type: "array",
          items: { type: "string" },
          description: "Array of label IDs to apply to the issue",
        },
      },
      required: ["team_id", "title"],
    },
  },
  {
    name: "update_issue",
    description:
      "Update an existing issue. Pass only the fields you want to change; pass null to CLEAR a reference or value field (e.g. developer_id: null unassigns, cycle_id: null removes from the cycle, due_date: null clears the date). Accepts either a Convex document ID or a human-readable identifier like 'QA-8'.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
        title: { type: "string", description: "New title" },
        description: { type: "string", description: "New description" },
        status: {
          type: "string",
          description:
            "New status; must be one of the workflow states of the ISSUE'S OWN team (use get_team on the issue's teamId to list them — states differ per team)",
        },
        priority: {
          type: "string",
          description: "New priority: urgent, high, medium, low, or none",
        },
        assignee_id: {
          type: "string",
          description:
            "Deprecated single-assignee field. Prefer the role fields below — those are what the UI displays.",
        },
        type: {
          type: "string",
          enum: ["story", "bug", "enhancement", "task"],
          description: "Issue type.",
        },
        product_lead_id: {
          type: ["string", "null"],
          description: "User ID for the Product Lead role; null clears it",
        },
        designer_id: {
          type: ["string", "null"],
          description: "User ID for the Designer role; null clears it",
        },
        developer_id: {
          type: ["string", "null"],
          description: "User ID for the Developer role; null clears it",
        },
        qa_id: {
          type: ["string", "null"],
          description: "User ID for the QA role; null clears it",
        },
        project_id: {
          type: ["string", "null"],
          description: "New project ID; null clears it",
        },
        milestone_id: {
          type: ["string", "null"],
          description: "New milestone ID within the issue's project; null clears it",
        },
        cycle_id: {
          type: ["string", "null"],
          description:
            "Cycle (sprint) to place the issue in; must belong to the issue's workspace (use list_cycles). null removes it from its cycle.",
        },
        parent_issue_id: {
          type: ["string", "null"],
          description:
            "Parent issue's Convex document ID, making this a sub-issue; null detaches it from its parent",
        },
        start_date: {
          type: ["number", "null"],
          description: "New start date as Unix timestamp in milliseconds; null clears it",
        },
        due_date: {
          type: ["number", "null"],
          description: "New due date as Unix timestamp in milliseconds; null clears it",
        },
        estimate: {
          type: ["number", "null"],
          description: "New story point estimate; null clears it",
        },
        label_ids: {
          type: "array",
          items: { type: "string" },
          description:
            "Replace-set of label IDs. When provided, the issue's labels become exactly this set; pass [] to clear all labels. Omit to leave labels unchanged.",
        },
        agent_thread_id: {
          type: "string",
          description:
            "Claim token of an automation agent, with a colon in it (e.g. agent:<issue id>). Persists to the issue's agentThreadId.",
        },
      },
      required: ["issue_id"],
    },
  },
  {
    name: "delete_issue",
    description:
      "Delete an issue and all its associated data (labels, comments, activities, relations, subscriptions). Only admins and the issue's creator may. Accepts either a Convex document ID or a human-readable identifier like 'QA-8'.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
      },
      required: ["issue_id"],
    },
  },
  {
    name: "search_issues",
    description:
      "Full-text search issues by title. Returns matching issues with identifiers, status, and priority.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        query: {
          type: "string",
          description:
            "Search query to match against issue titles (required)",
        },
        limit: {
          type: "number",
          description: "Maximum number of results (default: 10, max: 50)",
        },
      },
      required: ["query"],
    },
  },

  // ─── Projects ────────────────────────────────────────────────────────────────

  {
    name: "list_projects",
    description:
      "List all projects in a workspace with progress stats, issue counts, and lead info.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
      },
    },
  },
  {
    name: "get_project",
    description:
      "Get detailed information about a project including its milestones (with IDs and issue counts), issue stats, and lead.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: {
          type: "string",
          description: "The project ID to retrieve (required)",
        },
      },
      required: ["project_id"],
    },
  },
  {
    name: "create_project",
    description: "Create a new project in a workspace. Only the workspace's admins may.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        name: {
          type: "string",
          description: "Project name (required)",
        },
        description: {
          type: "string",
          description: "Project description",
        },
        icon: { type: "string", description: "Emoji icon" },
        color: { type: "string", description: "Hex color code" },
        status: {
          type: "string",
          description:
            "Project status: planned, in_progress, paused, completed, or cancelled (default: planned)",
        },
        lead_id: {
          type: "string",
          description: "User ID for the project lead",
        },
        start_date: {
          type: "number",
          description: "Start date as Unix timestamp in milliseconds",
        },
        target_date: {
          type: "number",
          description: "Target date as Unix timestamp in milliseconds",
        },
      },
      required: ["name"],
    },
  },
  {
    name: "update_project",
    description:
      "Update an existing project. Pass only the fields you want to change. Only its lead and the workspace's admins may.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: {
          type: "string",
          description: "The project ID to update (required)",
        },
        name: { type: "string", description: "New name" },
        description: { type: "string", description: "New description" },
        icon: { type: "string", description: "New emoji icon" },
        color: { type: "string", description: "New hex color" },
        status: {
          type: "string",
          description:
            "New status: planned, in_progress, paused, completed, or cancelled",
        },
        lead_id: {
          type: "string",
          description: "New project lead user ID",
        },
        start_date: {
          type: "number",
          description: "New start date as Unix timestamp in milliseconds",
        },
        target_date: {
          type: "number",
          description: "New target date as Unix timestamp in milliseconds",
        },
      },
      required: ["project_id"],
    },
  },

  // ─── Milestones ─────────────────────────────────────────────────────────────
  // A milestone is a checkpoint inside one project, holding some of its issues.
  // get_project lists a project's milestones with their IDs and issue counts.

  {
    name: "create_milestone",
    description:
      "Add a milestone to a project. It goes after the project's last milestone. Returns its ID; put issues in it with add_issues_to_milestone.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "The project's ID (required)" },
        name: { type: "string", description: "Milestone name, e.g. 'Phase 2' (required)" },
        target_date: { type: "number", description: "Target date as Unix timestamp in milliseconds" },
      },
      required: ["project_id", "name"],
    },
  },
  {
    name: "update_milestone",
    description:
      "Rename a milestone or change its target date. Pass only what changes. Milestone IDs come from get_project.",
    inputSchema: {
      type: "object",
      properties: {
        milestone_id: { type: "string", description: "The milestone's ID (required)" },
        name: { type: "string", description: "New name" },
        target_date: {
          type: ["number", "null"],
          description: "New target date as Unix timestamp in milliseconds; null clears it",
        },
      },
      required: ["milestone_id"],
    },
  },
  {
    name: "delete_milestone",
    description:
      "Delete a milestone. Its issues stay in the project, just without a milestone; the result says how many were unlinked.",
    inputSchema: {
      type: "object",
      properties: {
        milestone_id: { type: "string", description: "The milestone's ID (required)" },
      },
      required: ["milestone_id"],
    },
  },
  {
    name: "add_issues_to_milestone",
    description:
      "Put issues into a milestone (moving them out of any other milestone). Each issue must already be in the milestone's project; any that isn't, or can't be found, is listed in skipped with the reason. To take an issue out of its milestone, use update_issue with milestone_id null.",
    inputSchema: {
      type: "object",
      properties: {
        milestone_id: { type: "string", description: "The milestone's ID (required)" },
        issue_ids: {
          type: "array",
          items: { type: "string" },
          description: "Issues to add: Convex IDs or identifiers like 'APP-12' (required, at most 100)",
        },
      },
      required: ["milestone_id", "issue_ids"],
    },
  },

  // ─── Teams ───────────────────────────────────────────────────────────────────

  {
    name: "list_teams",
    description: "List all teams in a workspace with member counts.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
      },
    },
  },
  {
    name: "get_team",
    description:
      "Get detailed team information including members and workflow states.",
    inputSchema: {
      type: "object",
      properties: {
        team_id: {
          type: "string",
          description: "The team ID to retrieve (required)",
        },
      },
      required: ["team_id"],
    },
  },

  // ─── Labels ──────────────────────────────────────────────────────────────────

  {
    name: "list_labels",
    description:
      "List labels in a workspace, optionally filtered by team.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        team_id: {
          type: "string",
          description: "Optional team ID to filter labels by",
        },
      },
    },
  },
  {
    name: "create_label",
    description:
      "Create a new label in a workspace, optionally scoped to a team.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        name: {
          type: "string",
          description: "Label name (required)",
        },
        color: {
          type: "string",
          description: "Hex color code (required)",
        },
        team_id: {
          type: "string",
          description: "Optional team ID to scope the label to",
        },
      },
      required: ["name", "color"],
    },
  },
  {
    name: "update_label",
    description:
      "Update a label's name or color. Pass only the fields you want to change.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        label_id: {
          type: "string",
          description: "The label ID to update (required)",
        },
        name: { type: "string", description: "New label name" },
        color: { type: "string", description: "New hex color code" },
      },
      required: ["label_id"],
    },
  },
  {
    name: "delete_label",
    description:
      "Delete a label and remove it from all issues it is applied to. Only the workspace's admins may.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        label_id: {
          type: "string",
          description: "The label ID to delete (required)",
        },
      },
      required: ["label_id"],
    },
  },

  // ─── Members ─────────────────────────────────────────────────────────────────

  {
    name: "list_members",
    description:
      "List all members in a workspace with their roles and user info.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
      },
    },
  },

  // ─── Cycles ──────────────────────────────────────────────────────────────────

  {
    name: "list_cycles",
    description:
      "List cycles (sprints) in a workspace, newest first, optionally filtered by status. Returns cycle ID, name, status, and start/end dates. Use to discover cycle IDs for add_issues_to_cycle or list_issues.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: WORKSPACE_ID_PROP,
        status: {
          type: "string",
          enum: ["draft", "active", "completed"],
          description: "Filter by cycle status",
        },
      },
    },
  },
  {
    name: "add_issues_to_cycle",
    description:
      "Add one or more issues to a cycle (sprint). Sets the cycleId on each issue. Returns the count actually added plus any skipped IDs (missing, or in a different workspace than the cycle).",
    inputSchema: {
      type: "object",
      properties: {
        cycle_id: {
          type: "string",
          description: "The cycle ID to add issues to (required)",
        },
        issue_ids: {
          type: "array",
          items: { type: "string" },
          description:
            "Array of issue IDs to add to the cycle (required)",
        },
      },
      required: ["cycle_id", "issue_ids"],
    },
  },

  // ─── Comments ────────────────────────────────────────────────────────────────

  {
    name: "list_comments",
    description:
      "List comments on an issue, oldest first. Returns each comment's body, author, and timestamps. Accepts either a Convex document ID or a human-readable identifier like 'QA-8'. When using an identifier, workspace_id is required for account-level API keys.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
      },
      required: ["issue_id"],
    },
  },
  {
    name: "add_comment",
    description:
      "Add a comment to an issue, attributed to the API key owner. Supports inline media: pass images/videos/files in `media`, each as base64 bytes or a public http(s) URL the server downloads, and they render in the comment exactly like editor uploads (images inline, videos with a player, other files as a chip). For a file you saw in Slack, pass its Slack file link, or its message's link, as url. If you only see the file (e.g. an image the user pasted into chat) and can't produce its bytes or a link, use create_upload_link instead. Accepts either a Convex document ID or a human-readable identifier like 'QA-8'.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
        body: {
          type: "string",
          description:
            "Comment body text (plain text, markdown, or HTML). Optional when media is provided.",
        },
        media: {
          type: "array",
          maxItems: 8,
          items: {
            type: "object",
            properties: {
              name: {
                type: "string",
                description: "File name, e.g. 'screenshot.png'. Required with data_base64; defaults to the URL's file name with url.",
              },
              mime_type: {
                type: "string",
                description:
                  "MIME type, e.g. 'image/png', 'video/mp4'. Drives how it renders. Defaults to the download's Content-Type for url, else application/octet-stream.",
              },
              data_base64: {
                type: "string",
                description: "File contents, base64-encoded. Give this or url.",
              },
              url: {
                type: "string",
                description:
                  "Public http(s) link the server downloads (max 25 MB). Google Drive 'anyone with the link' and Dropbox share links work, and so do Slack links, fetched through the workspace's Slack connection: the file's permalink or files.slack.com URL, or the link to the Slack message it was posted in (if that message has several files, give the file's name as name). Give this or data_base64.",
              },
            },
          },
          description:
            "Inline media appended after the body, rendered like editor uploads. With data_base64 keep the total request well under ~10 MB.",
        },
        mentions: {
          type: "array",
          items: { type: "string" },
          description:
            "User IDs to @mention; each is prepended as a mention span and notified",
        },
      },
      required: ["issue_id"],
    },
  },
  {
    name: "update_comment",
    description:
      "Replace the body of a comment. Only comments written by the API key owner can be edited. Get comment IDs from list_comments. Editing doesn't notify anyone, even if the new body adds @mentions.",
    inputSchema: {
      type: "object",
      properties: {
        comment_id: {
          type: "string",
          description: "The comment ID from list_comments (required)",
        },
        body: {
          type: "string",
          description: "New comment body (plain text, markdown, or HTML) (required)",
        },
      },
      required: ["comment_id", "body"],
    },
  },
  {
    name: "delete_comment",
    description:
      "Delete a comment. Only comments written by the API key owner can be deleted. Get comment IDs from list_comments.",
    inputSchema: {
      type: "object",
      properties: {
        comment_id: {
          type: "string",
          description: "The comment ID from list_comments (required)",
        },
      },
      required: ["comment_id"],
    },
  },

  {
    name: "move_issue_to_team",
    description:
      "Move an issue to another team in the same workspace. The identifier is KEPT (an issue created as QA-8 stays QA-8 after moving — identifiers are frozen so links survive). Status becomes the target team's default state unless target_status names one of the target team's workflow states. Accepts a Convex document ID or identifier like 'QA-8'.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
        target_team_id: {
          type: "string",
          description: "Team ID to move the issue into (required; use list_teams)",
        },
        target_status: {
          type: "string",
          description:
            "Optional status in the TARGET team's workflow (see get_team on the target team). Defaults to that team's default state.",
        },
      },
      required: ["issue_id", "target_team_id"],
    },
  },

  // ─── Attachments ─────────────────────────────────────────────────────────────

  {
    name: "add_attachment",
    description:
      "Attach a file to an issue — send its contents as base64, or a public http(s) URL the server downloads and stores. The type (image/video/file) is inferred from the MIME type, and the attachment appears in the issue's Attachments section and in get_issue_context with a signed URL. To link a page rather than store a copy (PR, doc), use add_link_attachment. For a file from Slack, pass its Slack file link, or its message's link, as url. If you can't produce the bytes or a link, use create_upload_link. Accepts a Convex document ID or identifier like 'QA-8'.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
        name: {
          type: "string",
          description: "File name shown in the UI, e.g. 'screenshot.png'. Required with data_base64; defaults to the URL's file name with url.",
        },
        data_base64: {
          type: "string",
          description: "File contents, base64-encoded. Give this or url.",
        },
        url: {
          type: "string",
          description:
            "Public http(s) link the server downloads and stores (max 25 MB). Google Drive 'anyone with the link' and Dropbox share links work, and so do Slack links, fetched through the workspace's Slack connection: the file's permalink or files.slack.com URL, or the link to the Slack message it was posted in (if that message has several files, give the file's name as name). Give this or data_base64.",
        },
        mime_type: {
          type: "string",
          description:
            "MIME type, e.g. 'image/png', 'application/pdf'. Defaults to the download's Content-Type for url, else application/octet-stream.",
        },
      },
      required: ["issue_id"],
    },
  },
  {
    name: "create_upload_link",
    description:
      "Get a one-time link where the user drops files (screenshots, videos, any file) to post them on an issue as a comment by you. Use this when you can see a file but can't send its bytes — e.g. in claude.ai or Claude Desktop, an image the user pasted into chat. Not for Slack files: pass their Slack file or message link as a media url instead. Give the user the link; it expires in 30 minutes and works once. Optionally pre-fill the comment text. Accepts a Convex document ID or identifier like 'QA-8'.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
        comment: {
          type: "string",
          description: "Comment text posted with the files (plain text or markdown). The user can edit it before posting.",
        },
      },
      required: ["issue_id"],
    },
  },
  {
    name: "add_link_attachment",
    description:
      "Attach a URL to an issue (PR, document, externally hosted file). Shows up alongside file attachments. Accepts a Convex document ID or identifier like 'QA-8'.",
    inputSchema: {
      type: "object",
      properties: {
        issue_id: {
          type: "string",
          description:
            "The issue ID (Convex document ID) or identifier (e.g. 'QA-8') (required)",
        },
        workspace_id: WORKSPACE_ID_PROP,
        url: {
          type: "string",
          description: "http(s) URL to attach (required)",
        },
        name: {
          type: "string",
          description: "Display name for the link. Defaults to the URL.",
        },
      },
      required: ["issue_id", "url"],
    },
  },
  {
    name: "remove_attachment",
    description:
      "Remove an attachment from an issue and delete its stored file. Get attachment IDs from get_issue_context.",
    inputSchema: {
      type: "object",
      properties: {
        attachment_id: {
          type: "string",
          description: "The attachment's Convex document ID (required)",
        },
      },
      required: ["attachment_id"],
    },
  },

  ...EXTENSION_TOOLS,
];
