# Kumo Toban: MCP server setup

Kumo has an [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) server, so AI agents can manage issues, projects, teams, and more across your workspaces.

Open **Settings → AI agents** in your workspace and choose your client. Toban fills in the server address, shows the install command for the [12 agent skills](agent-skills.md) and suggests a first prompt for one of your projects. You can also follow the manual steps below.

Admins and owners can choose **New API key** on that page. **Read only** covers issues, teams, projects, labels and members. **Developer** adds `issues:write`, including the ability to delete issues and comments. Both presets are limited to the current workspace. Save the key when it appears and use **Settings → API keys** to revoke it.

**Test connection** calls `list_workspaces` from your browser and checks for the current workspace. To check the client itself, start a new session and ask your agent to call the same tool. If the browser succeeds but the agent fails, check the server URL and make sure the process launching the agent has `TOBAN_API_KEY` set.

**Transport**: Streamable HTTP (JSON-RPC 2.0 over POST)
**Endpoint**: Use `https://YOUR-SERVER/mcp` with Docker, `http://localhost:3000/mcp` for the local Docker setup, or `https://<deployment>.convex.site/mcp` for a hosted Convex deployment.

---

## 1. Create an API Key

1. Open your workspace
2. Go to **Settings → API Keys** (requires admin role)
3. Click **New API key**
4. Give it a name (e.g. "Claude MCP")
5. Choose **Only some of it** and select the [scopes](#5-scopes) your agent needs. For a read-only first run, choose `issues:read`, `teams:read`, `projects:read`, `labels:read` and `members:read`.
6. Copy the generated key (starts with `km_`) — it's shown only once

> **Workspace vs Account keys**: A workspace-scoped key works with that workspace only. Account-level keys (created without a workspace) can access all workspaces the creator belongs to.

---

## 2. Configure Your MCP Client

### Codex

Set `TOBAN_API_KEY` in the environment where Codex runs. Keep the value out of project files. Replace the sample hostname with your server's address.

```bash
codex mcp add toban --url https://toban.example.com/mcp --bearer-token-env-var TOBAN_API_KEY
```

### Claude Code

Set `TOBAN_API_KEY` in your environment. Merge this entry into [the project's `.mcp.json`](https://code.claude.com/docs/en/mcp#environment-variable-expansion-in-mcp-json) and replace the sample hostname.

```json
{
  "mcpServers": {
    "kumo": {
      "type": "http",
      "url": "https://toban.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${TOBAN_API_KEY}"
      }
    }
  }
}
```

### Cursor

Set `TOBAN_API_KEY` in your environment. Merge this entry into [your MCP settings](https://cursor.com/docs/context/mcp) in `.cursor/mcp.json` and replace the sample hostname.

```json
{
  "mcpServers": {
    "kumo": {
      "url": "https://toban.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${env:TOBAN_API_KEY}"
      }
    }
  }
}
```

### Claude Desktop, Claude on the web and other apps that ask only for an address

Hosted connectors need a publicly reachable HTTPS address. For local Docker at `http://localhost:3000/mcp`, use an MCP client running on the same computer.

Add `https://YOUR-SERVER/mcp` as a custom connector, without a key. The app opens Kumo, where you sign in and allow it. OAuth grants your permissions in every workspace where you are a member. If you have access through a staff role alone, use a workspace key for that workspace. To disconnect an OAuth client, go to **Settings → Connected apps**.

### Generic MCP Client

Any MCP client that supports `streamable-http` transport can connect. Use:
- **URL**: `https://YOUR-SERVER/mcp`
- **Method**: POST
- **Auth**: Bearer token in `Authorization` header

---

## 3. Available Tools

Private teams and projects you can't open in Kumo aren't there for your key either: their issues aren't listed or found. A bot that works on a private team's issues needs its key made by someone on that team, or by an admin.

### Workspaces
| Tool | Description |
|------|-------------|
| `list_workspaces` | Discover the workspace a key is bound to. For account keys and OAuth, list the user’s workspace memberships. |

### Issues
| Tool | Description |
|------|-------------|
| `list_issues` | List issues with description excerpts. Filter by project or team, cycle, priority, a person in any role or a mention in the latest comment. See the filter rules below. |
| `get_issue` | Get detailed info about a single issue |
| `get_issue_context` | Read a full issue, comments, attachments, checklists, labels and visible linked issues. Pass the identifier as `issue_id` and include `workspace_id`. Private blockers outside your access are omitted. |
| `create_issue` | Create a new issue (requires team_id and title) |
| `update_issue` | Change the supplied fields on an issue. There is no expected-version check or exclusive claim. Coordinate edits to the same fields. |
| `move_issue_to_team` | Transfer an issue to another team in the same workspace. The issue keeps its identifier. |
| `delete_issue` | Delete an issue (its creator and admins only) |
| `search_issues` | Full-text search issues by title |

**Filtering `list_issues`**

- The server uses `status` only with `team_id`. When you supply `team_id`, the server ignores `project_id` even if you also supply `status`.
- For a project across teams, query by `project_id` alone and check each row's `status` locally. For one team's queue, query by `team_id` and `status`, then keep only rows matching the requested `projectId`.
- For a whole cycle, pass `cycle_id` across the workspace. For active work, drop rows with `isArchived` set to true. Apply limits after local filtering so unrelated or archived issues don't displace active ones.

### Projects
| Tool | Description |
|------|-------------|
| `list_projects` | List all projects with progress stats |
| `get_project` | Get project details including milestones (with issue counts) |
| `create_project` | Create a new project (admins only) |
| `update_project` | Update a project (its lead and admins only) |
| `create_milestone` | Add a milestone to a project |
| `update_milestone` | Rename a milestone or change its target date |
| `delete_milestone` | Delete a milestone (its issues stay in the project) |
| `add_issues_to_milestone` | Put issues (IDs or identifiers) into a milestone of their project |

### Teams
| Tool | Description |
|------|-------------|
| `list_teams` | List all teams with member counts |
| `get_team` | Get team details including members and workflow states |

### Labels
| Tool | Description |
|------|-------------|
| `list_labels` | List labels, optionally filtered by team |
| `create_label` | Create a new label |

### Members
| Tool | Description |
|------|-------------|
| `list_members` | List all workspace members with roles |

### Cycles
| Tool | Description |
|------|-------------|
| `list_cycles` | Find cycles in the workspace, optionally filtered by status |
| `add_issues_to_cycle` | Add issues to a cycle (sprint) |

### Comments & attachments
| Tool | Description |
|------|-------------|
| `list_comments` | Read comments on an issue |
| `add_comment` | Add a comment to an issue, optionally with inline media (base64 bytes or a public URL) |
| `update_comment` | Replace the body of your own comment |
| `delete_comment` | Delete your own comment |
| `add_attachment` | Store a file in the issue's Attachments (base64 bytes or a public URL) |
| `add_link_attachment` | Attach a link (PR, doc) without storing a copy |
| `create_upload_link` | One-time page where a person drops files to post them on an issue as a comment |

---

## Attaching screenshots and files

An MCP tool only receives the text Claude writes, so Claude can't hand over the bytes of an image it can see. Pick the way that fits the client:

| Where you are | How files get attached |
|---|---|
| **claude.ai, Claude Desktop, Cursor — a file pasted into chat** | Ask Claude to attach it. It calls `create_upload_link` and gives you a link; drop the files there (or paste a screenshot) and they're posted on the issue as a comment by you. One use, 30 minutes, up to 8 files of 100 MB. |
| **The file has a public link** (Google Drive "anyone with the link", Dropbox, an image URL) | Claude passes the link as `url` in `add_comment` media or `add_attachment`; the server downloads it (25 MB max). Private links (Slack files, a Drive file only you can open) won't download — use the upload link. |
| **Claude Desktop, Claude Code, Cursor — a file on your computer** | Install the local `kumo-files` server (below) and say "attach ~/Desktop/bug.png to KUMO-30". |

### Local `kumo-files` server (Claude Desktop, Claude Code, Cursor)

A zero-dependency Node script (`scripts/kumo-files-mcp.mjs`, needs Node 18+) that runs on your machine with one tool, `attach_files(issue_id, paths, comment?, workspace?)`.

1. Copy it from your checkout of this repo:
   ```bash
   mkdir -p ~/.local/bin
   cp scripts/kumo-files-mcp.mjs ~/.local/bin/
   ```
2. Add it to your MCP config next to `kumo` — Claude Desktop: Settings → Developer → Edit Config (`claude_desktop_config.json`); Cursor: `~/.cursor/mcp.json`. Use full paths (run `which node` and `echo $HOME`):
   ```json
   {
     "mcpServers": {
       "kumo-files": {
         "command": "/opt/homebrew/bin/node",
         "args": ["/Users/YOU/.local/bin/kumo-files-mcp.mjs"],
         "env": {
           "KUMO_MCP_URL": "https://YOUR-SERVER/mcp",
           "KUMO_MCP_KEY": "km_YOUR_API_KEY_HERE",
           "KUMO_WORKSPACE": "your-workspace"
         }
       }
     }
   }
   ```
3. Restart the app. `KUMO_WORKSPACE` is the default board; Claude can pass another per call.

---

## 4. Multi-Workspace Access

For tools that operate at the workspace level (list_issues, create_issue, list_projects, etc.), pass the `workspace_id` parameter to target a specific workspace.

**Workspace-scoped keys**: `workspace_id` is optional — defaults to the key's workspace.

**Account-level keys**: `workspace_id` is required. Call `list_workspaces` first to discover available workspace IDs.

```
Step 1: Call list_workspaces → get workspace IDs
Step 2: Call list_teams with workspace_id → get team IDs
Step 3: Call create_issue with workspace_id + team_id + title
```

---

## 5. Scopes

API keys use scopes to control access. Format: `resource:action`.

| Scope | Access |
|-------|--------|
| `*` | Full access to everything |
| `issues:read` | Read issues |
| `issues:write` | Create, update, delete issues and comments |
| `projects:read` | Read projects |
| `projects:write` | Create and update projects |
| `teams:read` | Read teams |
| `labels:read` | Read labels |
| `labels:write` | Create labels |
| `members:read` | Read workspace members |

---

## 6. Protocol Details

The MCP server implements the [MCP specification (2025-03-26)](https://spec.modelcontextprotocol.io/) using Streamable HTTP transport.

**Supported JSON-RPC methods**:
- `initialize` — Returns server capabilities and info
- `notifications/initialized` — Client acknowledgment (returns 202)
- `ping` — Health check
- `tools/list` — Returns all available tools with schemas
- `tools/call` — Execute a tool with arguments

**Error codes**:
- `-32700` — Parse error (invalid JSON)
- `-32600` — Invalid request (bad JSON-RPC envelope)
- `-32601` — Method not found
- `-32602` — Invalid params (unknown tool or missing name)
- `-32603` — Internal error (auth failure)
