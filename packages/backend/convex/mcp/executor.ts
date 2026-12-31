/**
 * MCP Tool executor.
 *
 * Maps tool names to internal query/mutation calls.
 * Handles scope checking and error formatting.
 */

import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { type ApiAuth, checkRole, checkScope } from "../api/helpers";
import {
  mediaBlockHtml,
  directDownloadUrl,
  fetchPublic,
  urlFetchProblem,
  fileNameFromUrl,
  mimeFromContentType,
  slackFileId,
  slackMessageRef,
} from "../lib/commentMedia";
import { SITE_URL } from "../lib/emailHtml";
import { randomToken, sha256Hex } from "../lib/tokens";
import { uploadBlob } from "../lib/uploads";
import { runExtensionTool } from "../extensions/mcp";
import { toolErrorMessage } from "./errors";

interface McpToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

function success(data: unknown): McpToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function error(message: string): McpToolResult {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

/** Decode base64 (whitespace-tolerant) or throw a plain Error. */
function decodeBase64(data: string): Uint8Array {
  const binary = atob(data.replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const MAX_URL_MEDIA_BYTES = 25 * 1024 * 1024;

/** One media item as an MCP caller sends it: base64 bytes, or a public URL we fetch. */
interface MediaSource {
  name?: string;
  mime_type?: string;
  data_base64?: string;
  url?: string;
}

/**
 * The file behind a media item. `data_base64` is for callers that hold the
 * bytes; `url` is for clients that can't produce base64 (claude.ai, Claude
 * Desktop) but have a link. Throws an Error whose message is for the caller.
 */
async function loadMedia(
  ctx: ActionCtx,
  item: MediaSource,
  issueId: Id<"issues">,
): Promise<{ bytes: Uint8Array; name: string; mimeType: string }> {
  if (item.data_base64 && item.url) throw new Error("Give data_base64 or url, not both.");
  if (item.data_base64) {
    if (!item.name) throw new Error("name is required with data_base64.");
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(item.data_base64);
    } catch {
      throw new Error(`"${item.name}": data_base64 is not valid base64.`);
    }
    if (bytes.length === 0) throw new Error(`"${item.name}" is empty.`);
    return { bytes, name: item.name, mimeType: item.mime_type ?? "application/octet-stream" };
  }
  if (!item.url) throw new Error("Each file needs data_base64 or url.");

  const problem = urlFetchProblem(item.url);
  if (problem) throw new Error(`${item.url}: ${problem}.`);
  const fromSlack = !!(slackFileId(item.url) || slackMessageRef(item.url));
  const source: { url: string; name: string; mimeType?: string; headers?: Record<string, string> } = fromSlack
    ? await slackFile(ctx, item.url, issueId, item.name)
    : { url: directDownloadUrl(item.url), name: fileNameFromUrl(item.url) };
  const name = item.name ?? source.name;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  let res: Response;
  try {
    // Never follow a redirect with the Slack token: it could carry it off Slack.
    res = source.headers
      ? await fetch(source.url, { signal: abort.signal, redirect: "manual", headers: source.headers })
      : await fetchPublic(source.url, (host) => ctx.runAction(internal.hostAddresses.lookup, { host }), abort.signal);
  } catch {
    throw new Error(`Couldn't download ${item.url} (unreachable, private or took over 20s).`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`Couldn't download ${item.url}: HTTP ${res.status}. ${fromSlack ? "Slack refused the file." : "The link must be public."}`);
  const headerType = mimeFromContentType(res.headers.get("content-type"));
  if (headerType === "text/html") {
    throw new Error(`${item.url} is a web page, not a file. Use a direct download link, or create_upload_link.`);
  }
  if (Number(res.headers.get("content-length") ?? 0) > MAX_URL_MEDIA_BYTES) {
    throw new Error(`${item.url} is over 25 MB. Use create_upload_link instead.`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_URL_MEDIA_BYTES) throw new Error(`${item.url} is over 25 MB. Use create_upload_link instead.`);
  if (bytes.length === 0) throw new Error(`${item.url} returned an empty file.`);
  return { bytes, name, mimeType: item.mime_type ?? source.mimeType ?? headerType ?? "application/octet-stream" };
}

type SlackFileInfo = { id?: string; name?: string; title?: string; mimetype?: string; url_private_download?: string; url_private?: string };

/**
 * A Slack file's private download link and details, from Slack's API with the
 * Slack connection of the issue's own workspace (Settings → Slack), so one
 * workspace's Slack never reaches another's issues. `link` is the file's link or
 * the link to the message it was posted in; a message with several files
 * needs `wantedName`. A bot token reaches only channels the app is in.
 */
async function slackFile(
  ctx: ActionCtx,
  link: string,
  issueId: Id<"issues">,
  wantedName?: string,
): Promise<{ url: string; name: string; mimeType?: string; headers: Record<string, string> }> {
  const token = await ctx.runQuery(internal.slackTokens.getTokenForIssueInternal, { issueId });
  if (!token) throw new Error("This workspace has no Slack connection: an admin can add one in Settings → Slack. Until then, use create_upload_link.");
  const headers = { Authorization: `Bearer ${token}` };
  const slack = async (method: string, params: Record<string, string>) => {
    try {
      const res = await fetch(`https://slack.com/api/${method}?${new URLSearchParams(params)}`, { headers });
      return (await res.json()) as { ok?: boolean; error?: string; file?: SlackFileInfo; messages?: { ts?: string; files?: SlackFileInfo[] }[] };
    } catch {
      throw new Error(`Couldn't reach Slack (${method}).`);
    }
  };
  const refused = (what: string, error = "no reason given") =>
    new Error(
      `Slack wouldn't give ${what} (${error}). ` +
        (error === "missing_scope"
          ? "The Slack app needs the channels:history and groups:history scopes to read a message link: add them under OAuth & Permissions in the app's settings, then reinstall it."
          : ["invalid_auth", "token_revoked", "account_inactive"].includes(error)
            ? "The workspace's Slack connection no longer works: reconnect it in Settings → Slack."
            : "Add Kumo's Slack app to the channel it was posted in, or use create_upload_link."),
    );
  const fileById = async (id: string) => {
    const r = await slack("files.info", { file: id });
    if (!r.ok || !r.file) throw refused(`file ${id}`, r.error);
    return r.file;
  };

  let file: SlackFileInfo;
  const fileId = slackFileId(link);
  if (fileId) {
    file = await fileById(fileId);
  } else {
    const { channel, ts } = slackMessageRef(link)!;
    // Works for a thread reply's ts too; its parent can come back alongside it.
    const r = await slack("conversations.replies", { channel, ts, oldest: ts, latest: ts, inclusive: "true" });
    if (!r.ok) throw refused("that message", r.error);
    const files = r.messages?.find((m) => m.ts === ts)?.files ?? [];
    if (!files.length) throw new Error("That Slack message has no files.");
    const picked = files.length === 1 ? files[0] : files.find((f) => f.name === wantedName || f.title === wantedName);
    if (!picked) throw new Error(`That Slack message has ${files.length} files (${files.map((f) => f.name).join(", ")}): pass the one you want as name.`);
    // A Slack Connect file can come without its links in the message; files.info has them.
    file = picked.url_private || !picked.id ? picked : await fileById(picked.id);
  }
  const url = file.url_private_download ?? file.url_private;
  // The token goes only to Slack's own file host.
  if (!url || new URL(url).hostname !== "files.slack.com") throw new Error("Slack gave no download link for that file.");
  return { url, name: file.name ?? "file", mimeType: file.mimetype, headers };
}

/** The credential, and whether the tool it called changes anything. */
type Caller = ApiAuth & { writes: boolean };

type WorkspaceRecord = { _id: Id<"workspaces">; name: string; slug: string };

/**
 * Fetch the workspaces the credential reaches: its own when it is bound to one,
 * else all its owner belongs to.
 */
async function getAccessibleWorkspaces(
  ctx: ActionCtx,
  auth: ApiAuth,
): Promise<WorkspaceRecord[]> {
  const workspaces = await ctx.runQuery(
    internal.api.internal.listWorkspacesForUser,
    { userId: auth.userId },
  ) as WorkspaceRecord[];
  return auth.workspaceId ? workspaces.filter((ws) => ws._id === auth.workspaceId) : workspaces;
}

/**
 * Assert the key may touch a resource that lives in `workspaceId`.
 *
 * - Workspace-scoped API keys: the resource must live in the key's workspace.
 * - Account-level keys / OAuth grants: the owner must be a member of it.
 * - Both: the owner's role there must allow what the tool does.
 */
async function assertWorkspaceAccess(
  ctx: ActionCtx,
  auth: Caller,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  if (auth.workspaceId) {
    if (workspaceId !== auth.workspaceId) {
      throw new Error(
        "This API key is scoped to a different workspace and cannot access that resource.",
      );
    }
  } else {
    const workspaces = await getAccessibleWorkspaces(ctx, auth);
    if (!workspaces.some((ws) => ws._id === workspaceId)) {
      throw new Error(
        "The API key owner is not a member of the workspace that owns this resource.",
      );
    }
  }
  await checkRole(ctx, auth, workspaceId, auth.writes);
}

/**
 * Resolve the target workspace ID for an MCP tool call.
 *
 * Accepts a Convex document ID, workspace slug, or workspace name.
 * - Workspace-scoped API keys: locked to the key's workspace — an explicit
 *   workspace_id may only name that same workspace.
 * - Account-level API keys: requires explicit workspace_id arg.
 */
async function resolveWorkspaceId(
  ctx: ActionCtx,
  auth: Caller,
  argsWorkspaceId: string | undefined,
): Promise<Id<"workspaces">> {
  // No explicit arg — use key's default workspace
  if (!argsWorkspaceId) {
    if (!auth.workspaceId) {
      throw new Error(
        "workspace_id is required for account-level API keys. " +
        "Pass a workspace ID, slug, or name. Use list_workspaces to discover available workspaces.",
      );
    }
    await assertWorkspaceAccess(ctx, auth, auth.workspaceId);
    return auth.workspaceId;
  }

  // Quick check: if it matches the key's default workspace ID, no need to look it up
  if (argsWorkspaceId === auth.workspaceId) {
    await assertWorkspaceAccess(ctx, auth, auth.workspaceId);
    return auth.workspaceId;
  }

  // Resolve by ID, slug, or name
  const workspaces = await getAccessibleWorkspaces(ctx, auth);
  const needle = argsWorkspaceId.toLowerCase();
  const match = workspaces.find(
    (ws) => ws._id === argsWorkspaceId || ws.slug === needle || ws.name.toLowerCase() === needle,
  );

  if (!match) {
    throw new Error(
      `Workspace "${argsWorkspaceId}" not found. ` +
      `Pass a workspace ID, slug, or name. Use list_workspaces to discover available workspaces.`,
    );
  }

  // A workspace-scoped key must not cross into other workspaces the owner
  // happens to belong to — the key's binding is the boundary.
  await assertWorkspaceAccess(ctx, auth, match._id);

  return match._id;
}

/**
 * Resolve an issue_id argument that may be either a Convex document ID or
 * a human-readable identifier like "QA-8" or "PROD-12". An issue the
 * credential's owner can't see is not found, for every tool that takes one, so
 * it doesn't make an identifier ambiguous either: that error would reveal it.
 */
// Mirrors the team-identifier and workspace-prefix shape validated in
// teams.ts: a leading letter then alphanumerics. Letters-only here would make
// a prefix like "AGY2" fall through and be treated as a Convex document ID.
const IDENTIFIER_RE = /^[A-Za-z][A-Za-z0-9]*-\d+$/;

async function resolveIssueId(
  ctx: ActionCtx,
  auth: Caller,
  issueIdArg: string,
  argsWorkspaceId: string | undefined,
): Promise<Id<"issues">> {
  if (!IDENTIFIER_RE.test(issueIdArg)) {
    // Raw Convex document ID — verify it exists and the key may touch it
    // before handing it to any tool. Without this check a bare ID would walk
    // straight across workspace boundaries.
    const issue = await ctx.runQuery(internal.api.internal.getIssueById, {
      issueId: issueIdArg as Id<"issues">,
      userId: auth.userId,
    });
    if (!issue) {
      throw new Error(`Issue "${issueIdArg}" not found.`);
    }
    await assertWorkspaceAccess(ctx, auth, issue.workspaceId);
    return issueIdArg as Id<"issues">;
  }

  const identifier = issueIdArg.toUpperCase();

  // If explicit workspace_id is provided, only search that workspace
  if (argsWorkspaceId) {
    const wsId = await resolveWorkspaceId(ctx, auth, argsWorkspaceId);
    const resolved = await ctx.runQuery(
      internal.api.internal.resolveIssueByIdentifier,
      { workspaceId: wsId, identifier, userId: auth.userId },
    );
    if (!resolved) {
      throw new Error(`Issue "${issueIdArg}" not found in that workspace.`);
    }
    return resolved;
  }

  // Workspace-scoped key — search only the key's workspace.
  if (auth.workspaceId) {
    await assertWorkspaceAccess(ctx, auth, auth.workspaceId);
    const resolved = await ctx.runQuery(
      internal.api.internal.resolveIssueByIdentifier,
      { workspaceId: auth.workspaceId, identifier, userId: auth.userId },
    );
    if (!resolved) {
      throw new Error(
        `Issue "${issueIdArg}" not found in this key's workspace.`,
      );
    }
    return resolved;
  }

  // Account-level key with no explicit workspace — search all accessible workspaces
  const workspaces = await getAccessibleWorkspaces(ctx, auth);
  const matches: Array<{ issueId: Id<"issues">; workspaceName: string; workspaceId: Id<"workspaces"> }> = [];

  for (const ws of workspaces) {
    const resolved = await ctx.runQuery(
      internal.api.internal.resolveIssueByIdentifier,
      { workspaceId: ws._id, identifier, userId: auth.userId },
    );
    if (resolved) {
      matches.push({ issueId: resolved, workspaceName: ws.name, workspaceId: ws._id });
    }
  }

  if (matches.length === 0) {
    throw new Error(
      `Issue "${issueIdArg}" not found in any accessible workspace. ` +
      `Check that "${identifier}" is correct — identifiers are frozen at creation, so an issue keeps its original prefix even after moving team.`,
    );
  }

  if (matches.length > 1) {
    const list = matches
      .map((m) => `  - ${m.workspaceName} (${m.workspaceId})`)
      .join("\n");
    throw new Error(
      `Issue "${issueIdArg}" exists in multiple workspaces. ` +
      `Pass workspace_id to disambiguate:\n${list}`,
    );
  }

  await assertWorkspaceAccess(ctx, auth, matches[0]!.workspaceId);
  return matches[0]!.issueId;
}

/**
 * Execute an MCP tool by name.
 * Validates scope, calls the appropriate internal function, and returns formatted results.
 */
export async function executeTool(
  ctx: ActionCtx,
  credential: ApiAuth,
  toolName: string,
  args: Record<string, unknown>,
): Promise<McpToolResult> {
  // Going by the name, a tool with any other verb counts as a change until someone says otherwise.
  const auth: Caller = { ...credential, writes: !/^(get|list|search)_/.test(toolName) };
  try {
    switch (toolName) {
      // ─── Workspaces ──────────────────────────────────────────────────

      case "list_workspaces": {
        if (auth.workspaceId) await assertWorkspaceAccess(ctx, auth, auth.workspaceId);
        return success(await getAccessibleWorkspaces(ctx, auth));
      }

      // ─── Issues ────────────────────────────────────────────────────────

      case "list_issues": {
        checkScope(auth.scopes, "issues:read");
        const wsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(internal.api.internal.listIssues, {
          workspaceId: wsId,
          userId: auth.userId,
          teamId: args.team_id as Id<"teams"> | undefined,
          projectId: args.project_id as Id<"projects"> | undefined,
          status: args.status as string | undefined,
          priority: args.priority as string | undefined,
          cycleId: args.cycle_id as Id<"cycles"> | undefined,
          assignedUserId: args.assigned_user_id as Id<"users"> | undefined,
          mentionedUserId: args.mentioned_user_id as Id<"users"> | undefined,
          limit: args.limit as number | undefined,
        });
        // List responses stay light: descriptions are full Tiptap HTML and can
        // dwarf everything else in the payload. Replace with a plain-text
        // excerpt; get_issue / get_issue_context return the full body.
        const slim = (result as Array<Record<string, unknown>>).map((issue) => {
          const { description, ...rest } = issue;
          const text =
            typeof description === "string"
              ? description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
              : "";
          return {
            ...rest,
            description_excerpt:
              text.length > 160 ? `${text.slice(0, 160)}…` : text || undefined,
            has_description: Boolean(text),
          };
        });
        return success(slim);
      }

      case "get_issue": {
        checkScope(auth.scopes, "issues:read");
        const issueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(
          internal.api.internal.getIssueById,
          { issueId, userId: auth.userId },
        );
        if (!result) return error("Issue not found");
        return success(result);
      }

      case "get_issue_context": {
        checkScope(auth.scopes, "issues:read");
        const ctxIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(
          internal.api.internal.getIssueContext,
          { issueId: ctxIssueId, userId: auth.userId },
        );
        if (!result) return error("Issue not found");
        return success(result);
      }

      case "create_issue": {
        checkScope(auth.scopes, "issues:write");
        const createIssueWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        // Resolve creator from API key

        const result = await ctx.runMutation(
          internal.api.internal.createIssue,
          {
            workspaceId: createIssueWsId,
            teamId: args.team_id as Id<"teams">,
            title: args.title as string,
            description: args.description as string | undefined,
            priority: args.priority as string | undefined,
            type: args.type as string | undefined,
            assigneeId: args.assignee_id as Id<"users"> | undefined,
            productLeadId: args.product_lead_id as Id<"users"> | undefined,
            designerId: args.designer_id as Id<"users"> | undefined,
            developerId: args.developer_id as Id<"users"> | undefined,
            qaId: args.qa_id as Id<"users"> | undefined,
            projectId: args.project_id as Id<"projects"> | undefined,
            milestoneId: args.milestone_id as Id<"milestones"> | undefined,
            parentIssueId: args.parent_issue_id as Id<"issues"> | undefined,
            cycleId: args.cycle_id as Id<"cycles"> | undefined,
            status: args.status as string | undefined,
            startDate: args.start_date as number | undefined,
            dueDate: args.due_date as number | undefined,
            estimate: args.estimate as number | undefined,
            labelIds: args.label_ids as Id<"labels">[] | undefined,
            creatorId: auth.userId,
          },
        );
        return success(result);
      }

      case "update_issue": {
        checkScope(auth.scopes, "issues:write");
        const updateIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        const result = await ctx.runMutation(
          internal.api.internal.updateIssue,
          {
            issueId: updateIssueId,
            title: args.title as string | undefined,
            description: args.description as string | undefined,
            status: args.status as string | undefined,
            priority: args.priority as string | undefined,
            type: args.type as string | undefined,
            assigneeId: args.assignee_id as Id<"users"> | null | undefined,
            productLeadId: args.product_lead_id as Id<"users"> | null | undefined,
            designerId: args.designer_id as Id<"users"> | null | undefined,
            developerId: args.developer_id as Id<"users"> | null | undefined,
            qaId: args.qa_id as Id<"users"> | null | undefined,
            projectId: args.project_id as Id<"projects"> | null | undefined,
            milestoneId: args.milestone_id as Id<"milestones"> | null | undefined,
            cycleId: args.cycle_id as Id<"cycles"> | null | undefined,
            parentIssueId: args.parent_issue_id as Id<"issues"> | null | undefined,
            startDate: args.start_date as number | null | undefined,
            dueDate: args.due_date as number | null | undefined,
            estimate: args.estimate as number | null | undefined,
            labelIds: args.label_ids as Id<"labels">[] | undefined,
            agentThreadId: args.agent_thread_id as string | null | undefined,
            actorId: auth.userId,
          },
        );
        return success({ issueId: result });
      }

      case "delete_issue": {
        checkScope(auth.scopes, "issues:write");
        const deleteIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        await ctx.runMutation(internal.api.internal.deleteIssue, {
          issueId: deleteIssueId,
          userId: auth.userId,
        });
        return success({ deleted: true });
      }

      case "search_issues": {
        checkScope(auth.scopes, "issues:read");
        const searchWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const limit = Math.min((args.limit as number) ?? 10, 50);
        const result = await ctx.runQuery(
          internal.api.internal.searchIssues,
          {
            workspaceId: searchWsId,
            userId: auth.userId,
            query: args.query as string,
            limit,
          },
        );
        return success(result);
      }

      // ─── Projects ─────────────────────────────────────────────────────

      case "list_projects": {
        checkScope(auth.scopes, "projects:read");
        const listProjWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(
          internal.api.internal.listProjects,
          { workspaceId: listProjWsId, userId: auth.userId },
        );
        return success(result);
      }

      case "get_project": {
        checkScope(auth.scopes, "projects:read");
        const result = await ctx.runQuery(
          internal.api.internal.getProjectById,
          { projectId: args.project_id as Id<"projects">, userId: auth.userId },
        );
        if (!result) return error("Project not found");
        await assertWorkspaceAccess(ctx, auth, result.workspaceId);
        return success(result);
      }

      case "create_project": {
        checkScope(auth.scopes, "projects:write");
        const createProjWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runMutation(
          internal.api.internal.createProject,
          {
            workspaceId: createProjWsId,
            userId: auth.userId,
            name: args.name as string,
            description: args.description as string | undefined,
            icon: args.icon as string | undefined,
            color: args.color as string | undefined,
            status: args.status as string | undefined,
            leadId: args.lead_id as Id<"users"> | undefined,
            startDate: args.start_date as number | undefined,
            targetDate: args.target_date as number | undefined,
          },
        );
        return success({ projectId: result });
      }

      case "update_project": {
        checkScope(auth.scopes, "projects:write");
        const existing = await ctx.runQuery(
          internal.api.internal.getProjectById,
          { projectId: args.project_id as Id<"projects">, userId: auth.userId },
        );
        if (!existing) return error("Project not found");
        await assertWorkspaceAccess(ctx, auth, existing.workspaceId);
        const result = await ctx.runMutation(
          internal.api.internal.updateProject,
          {
            projectId: args.project_id as Id<"projects">,
            userId: auth.userId,
            name: args.name as string | undefined,
            description: args.description as string | undefined,
            icon: args.icon as string | undefined,
            color: args.color as string | undefined,
            status: args.status as string | undefined,
            leadId: args.lead_id as Id<"users"> | undefined,
            startDate: args.start_date as number | undefined,
            targetDate: args.target_date as number | undefined,
          },
        );
        return success({ projectId: result });
      }

      // ─── Milestones ───────────────────────────────────────────────────

      case "create_milestone": {
        checkScope(auth.scopes, "projects:write");
        const project = await ctx.runQuery(internal.api.internal.getProjectById, {
          projectId: args.project_id as Id<"projects">,
          userId: auth.userId,
        });
        if (!project) return error("Project not found");
        await assertWorkspaceAccess(ctx, auth, project.workspaceId);
        const milestoneId = await ctx.runMutation(internal.api.internal.createMilestone, {
          projectId: project._id,
          name: args.name as string,
          targetDate: args.target_date as number | undefined,
        });
        return success({ milestoneId });
      }

      case "update_milestone":
      case "delete_milestone":
      case "add_issues_to_milestone": {
        checkScope(auth.scopes, toolName === "add_issues_to_milestone" ? "issues:write" : "projects:write");
        const milestone = await ctx.runQuery(internal.api.internal.getMilestoneById, {
          milestoneId: args.milestone_id as Id<"milestones">,
          userId: auth.userId,
        });
        if (!milestone) return error("Milestone not found");
        await assertWorkspaceAccess(ctx, auth, milestone.workspaceId);

        if (toolName === "update_milestone") {
          await ctx.runMutation(internal.api.internal.updateMilestone, {
            milestoneId: milestone._id,
            name: args.name as string | undefined,
            targetDate: args.target_date as number | null | undefined,
          });
          return success({ milestoneId: milestone._id });
        }
        if (toolName === "delete_milestone") {
          return success(await ctx.runMutation(internal.api.internal.removeMilestone, { milestoneId: milestone._id, userId: auth.userId }));
        }

        const issueIds = args.issue_ids as string[] | undefined;
        if (!Array.isArray(issueIds) || issueIds.length === 0) return error("Give at least one issue in issue_ids.");
        if (issueIds.length > 100) return error("At most 100 issues at a time.");
        // Each goes through update_issue's path: the same project check, and the
        // change lands in the issue's activity history.
        let added = 0;
        const skipped: Array<{ issue: string; reason: string }> = [];
        for (const raw of issueIds) {
          try {
            const issueId = await resolveIssueId(ctx, auth, raw, milestone.workspaceId);
            await ctx.runMutation(internal.api.internal.updateIssue, {
              issueId,
              milestoneId: milestone._id,
              actorId: auth.userId,
            });
            added++;
          } catch (err) {
            skipped.push({ issue: raw, reason: toolErrorMessage(err) });
          }
        }
        return success({ added, skipped });
      }

      // ─── Teams ────────────────────────────────────────────────────────

      case "list_teams": {
        checkScope(auth.scopes, "teams:read");
        const listTeamsWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(
          internal.api.internal.listTeams,
          { workspaceId: listTeamsWsId, userId: auth.userId },
        );
        return success(result);
      }

      case "get_team": {
        checkScope(auth.scopes, "teams:read");
        const result = await ctx.runQuery(
          internal.api.internal.getTeamById,
          { teamId: args.team_id as Id<"teams">, userId: auth.userId },
        );
        if (!result) return error("Team not found");
        await assertWorkspaceAccess(ctx, auth, result.workspaceId);
        return success(result);
      }

      // ─── Labels ───────────────────────────────────────────────────────

      case "list_labels": {
        checkScope(auth.scopes, "labels:read");
        const listLabelsWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(
          internal.api.internal.listLabels,
          {
            workspaceId: listLabelsWsId,
            userId: auth.userId,
            teamId: args.team_id as Id<"teams"> | undefined,
          },
        );
        return success(result);
      }

      case "create_label": {
        checkScope(auth.scopes, "labels:write");
        const createLabelWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runMutation(
          internal.api.internal.createLabel,
          {
            workspaceId: createLabelWsId,
            userId: auth.userId,
            name: args.name as string,
            color: args.color as string,
            teamId: args.team_id as Id<"teams"> | undefined,
          },
        );
        return success({ labelId: result });
      }

      case "update_label": {
        checkScope(auth.scopes, "labels:write");
        const updateLabelWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runMutation(
          internal.api.internal.updateLabel,
          {
            labelId: args.label_id as Id<"labels">,
            workspaceId: updateLabelWsId,
            userId: auth.userId,
            name: args.name as string | undefined,
            color: args.color as string | undefined,
          },
        );
        return success({ labelId: result });
      }

      case "delete_label": {
        checkScope(auth.scopes, "labels:write");
        const deleteLabelWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        await ctx.runMutation(
          internal.api.internal.deleteLabel,
          {
            labelId: args.label_id as Id<"labels">,
            workspaceId: deleteLabelWsId,
            userId: auth.userId,
          },
        );
        return success({ deleted: true });
      }

      // ─── Members ──────────────────────────────────────────────────────

      case "list_members": {
        checkScope(auth.scopes, "members:read");
        const listMembersWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(
          internal.api.internal.listMembers,
          { workspaceId: listMembersWsId },
        );
        return success(result);
      }

      // ─── Cycles ───────────────────────────────────────────────────────

      case "list_cycles": {
        checkScope(auth.scopes, "issues:read");
        const listCyclesWsId = await resolveWorkspaceId(ctx, auth, args.workspace_id as string | undefined);
        const result = await ctx.runQuery(internal.api.internal.listCycles, {
          workspaceId: listCyclesWsId,
          status: args.status as "draft" | "active" | "completed" | undefined,
        });
        return success(result);
      }

      case "add_issues_to_cycle": {
        checkScope(auth.scopes, "issues:write");
        const cycle = await ctx.runQuery(internal.api.internal.getCycleById, {
          cycleId: args.cycle_id as Id<"cycles">,
        });
        if (!cycle) return error("Cycle not found");
        await assertWorkspaceAccess(ctx, auth, cycle.workspaceId);
        const result = await ctx.runMutation(
          internal.api.internal.addIssuesToCycle,
          {
            cycleId: args.cycle_id as Id<"cycles">,
            issueIds: args.issue_ids as Id<"issues">[],
            userId: auth.userId,
          },
        );
        return success(result);
      }

      // ─── Comments ─────────────────────────────────────────────────────

      case "list_comments": {
        checkScope(auth.scopes, "issues:read");
        const listCommentsIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        const comments = await ctx.runQuery(
          internal.api.internal.listComments,
          { issueId: listCommentsIssueId },
        );
        return success({ comments });
      }

      case "add_comment": {
        checkScope(auth.scopes, "issues:write");
        // Resolve author from API key

        const commentIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);

        // Get issue to determine workspaceId
        const issue = await ctx.runQuery(
          internal.api.internal.getIssueById,
          { issueId: commentIssueId, userId: auth.userId },
        );
        if (!issue) return error("Issue not found");

        const body = (args.body as string | undefined) ?? "";
        const media = args.media as MediaSource[] | undefined;
        if (!body.trim() && (!media || media.length === 0)) {
          return error("Provide body text, media, or both.");
        }
        if (media && media.length > 8) {
          return error("At most 8 media items per comment.");
        }
        // Before any media is fetched or stored: addComment checks again, but too late for those.
        await ctx.runQuery(internal.api.internal.assertIssueVisible, { issueId: commentIssueId, userId: auth.userId });

        // Store each media item and render it as inline Tiptap HTML.
        let mediaHtml = "";
        for (const item of media ?? []) {
          let file: Awaited<ReturnType<typeof loadMedia>>;
          try {
            file = await loadMedia(ctx, item, commentIssueId);
          } catch (err) {
            return error(`Media: ${toolErrorMessage(err)}`);
          }
          // Checked before storing, on the Blob that gets stored, so a refused file never reaches storage.
          const { blob, refused } = uploadBlob(file.bytes, file.mimeType);
          if (refused) return error(`Media "${file.name}": ${refused}`);
          const storageId = await ctx.storage.store(blob);
          const url = await ctx.storage.getUrl(storageId);
          if (!url) return error(`Failed to store media "${file.name}".`);
          mediaHtml += mediaBlockHtml(url, file.name, file.mimeType, file.bytes.length);
        }

        const commentId = await ctx.runMutation(
          internal.api.internal.addComment,
          {
            issueId: commentIssueId,
            workspaceId: issue.workspaceId,
            authorId: auth.userId,
            body,
            mentions: args.mentions as Id<"users">[] | undefined,
            mediaHtml: mediaHtml || undefined,
          },
        );
        return success({ commentId, mediaCount: media?.length ?? 0 });
      }

      case "update_comment":
      case "delete_comment": {
        checkScope(auth.scopes, "issues:write");
        const commentId = args.comment_id as Id<"comments">;
        const comment = await ctx.runQuery(internal.api.internal.getCommentById, { commentId, userId: auth.userId });
        if (!comment) return error("Comment not found");
        await assertWorkspaceAccess(ctx, auth, comment.workspaceId);
        if (toolName === "delete_comment") {
          await ctx.runMutation(internal.api.internal.deleteComment, { commentId, userId: auth.userId });
          return success({ deleted: true, commentId });
        }
        const body = (args.body as string | undefined) ?? "";
        if (!body.trim()) return error("body is required. To remove a comment, use delete_comment.");
        await ctx.runMutation(internal.api.internal.updateComment, { commentId, userId: auth.userId, body });
        return success({ commentId });
      }

      case "move_issue_to_team": {
        checkScope(auth.scopes, "issues:write");
        const moveIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        const result = await ctx.runMutation(
          internal.api.internal.moveIssueToTeam,
          {
            issueId: moveIssueId,
            targetTeamId: args.target_team_id as Id<"teams">,
            targetStatus: args.target_status as string | undefined,
            actorId: auth.userId,
          },
        );
        return success(result);
      }

      // ─── Attachments ──────────────────────────────────────────────────

      case "add_attachment": {
        checkScope(auth.scopes, "issues:write");
        const attachIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        // Before the file is fetched or stored: createAttachmentRecord checks again, but too late for that.
        await ctx.runQuery(internal.api.internal.assertIssueVisible, { issueId: attachIssueId, userId: auth.userId });

        // JSON-RPC args are capped well below Convex's limits, and URL
        // downloads at 25 MB, so either stays under the 100 MB ceiling.
        let file: Awaited<ReturnType<typeof loadMedia>>;
        try {
          file = await loadMedia(ctx, {
            name: args.name as string | undefined,
            mime_type: args.mime_type as string | undefined,
            data_base64: args.data_base64 as string | undefined,
            url: args.url as string | undefined,
          }, attachIssueId);
        } catch (err) {
          return error(toolErrorMessage(err));
        }
        const { bytes, name, mimeType } = file;
        const { blob, refused } = uploadBlob(bytes, mimeType);
        if (refused) return error(refused);

        const storageId = await ctx.storage.store(blob);
        const storedUrl = await ctx.storage.getUrl(storageId);

        const attachmentType = mimeType.startsWith("image/")
          ? ("image" as const)
          : mimeType.startsWith("video/")
            ? ("video" as const)
            : ("file" as const);

        const attachmentId = await ctx.runMutation(
          internal.api.internal.createAttachmentRecord,
          {
            issueId: attachIssueId,
            type: attachmentType,
            name,
            storageId,
            mimeType,
            size: bytes.length,
            createdBy: auth.userId,
          },
        );
        return success({
          attachmentId,
          type: attachmentType,
          size: bytes.length,
          url: storedUrl,
        });
      }

      case "create_upload_link": {
        checkScope(auth.scopes, "issues:write");
        const uploadIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        const token = randomToken();
        const link = await ctx.runMutation(internal.uploadLinks.createInternal, {
          tokenHash: await sha256Hex(token),
          issueId: uploadIssueId,
          createdBy: auth.userId,
          comment: (args.comment as string | undefined)?.trim() || undefined,
        });
        return success({
          url: `${SITE_URL}/upload/${token}`,
          issue: link.issueIdentifier,
          expires_at: new Date(link.expiresAt).toISOString(),
          instructions:
            "Give the user this link. They drop their files there (up to 8, 100 MB each), and the files are posted on the issue as a comment by you. It works once and expires in 30 minutes.",
        });
      }

      case "add_link_attachment": {
        checkScope(auth.scopes, "issues:write");
        const linkIssueId = await resolveIssueId(ctx, auth, args.issue_id as string, args.workspace_id as string | undefined);
        const url = args.url as string;
        if (!/^https?:\/\//i.test(url)) {
          return error("url must start with http:// or https://");
        }
        const attachmentId = await ctx.runMutation(
          internal.api.internal.createAttachmentRecord,
          {
            issueId: linkIssueId,
            type: "link",
            name: (args.name as string | undefined) ?? url,
            url,
            createdBy: auth.userId,
          },
        );
        return success({ attachmentId, type: "link" });
      }

      case "remove_attachment": {
        checkScope(auth.scopes, "issues:write");
        const attachment = await ctx.runQuery(
          internal.api.internal.getAttachmentById,
          { attachmentId: args.attachment_id as Id<"attachments">, userId: auth.userId },
        );
        if (!attachment) return error("Attachment not found");
        await assertWorkspaceAccess(ctx, auth, attachment.workspaceId);
        await ctx.runMutation(internal.api.internal.removeAttachment, {
          attachmentId: args.attachment_id as Id<"attachments">,
        });
        return success({ deleted: true });
      }

      default:
        return success(await runExtensionTool(ctx, auth, toolName, args));
    }
  } catch (err) {
    return error(toolErrorMessage(err));
  }
}
