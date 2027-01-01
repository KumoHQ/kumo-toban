export const AGENTS = [
  { value: "codex", label: "Codex" },
  { value: "claude-code", label: "Claude Code" },
  { value: "cursor", label: "Cursor" },
  { value: "other", label: "Other" },
] as const;

export type Agent = (typeof AGENTS)[number]["value"];

export const ACCESS = [
  { value: "read", label: "Read only" },
  { value: "developer", label: "Developer" },
] as const;

export type Access = (typeof ACCESS)[number]["value"];

export function agentScopes(access: Access) {
  const scopes = ["issues:read", "teams:read", "projects:read", "labels:read", "members:read"];
  if (access === "developer") scopes.push("issues:write");
  return scopes;
}

/** Docker's build-time site address is only reachable inside the container network. */
export function mcpEndpoint(siteUrl: string, sameOrigin: boolean, browserOrigin?: string) {
  const base = sameOrigin ? browserOrigin : siteUrl;
  return base ? new URL(base).origin + "/mcp" : null;
}

export function isLoopback(url: URL) {
  const host = url.hostname.replace(/\.$/, "");
  return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127(?:\.\d+){3}$/.test(host);
}

export function connectorGuidance(endpoint: string) {
  const url = new URL(endpoint);
  const hosted = "Hosted connectors need a publicly reachable HTTPS address.";
  if (isLoopback(url)) return `Use this address with a client on this computer. ${hosted}`;
  if (url.protocol !== "https:") return `Set up HTTPS before sending a key to this server. ${hosted}`;
  return hosted;
}

export function agentConfig(agent: Agent, endpoint: string) {
  switch (agent) {
    case "codex":
      return {
        instruction: "Run this command in your terminal to add Toban as an MCP server.",
        snippet: `codex mcp add toban --url ${endpoint} --bearer-token-env-var TOBAN_API_KEY`,
      };
    case "claude-code":
    case "cursor": {
      const claude = agent === "claude-code";
      const file = claude ? ".mcp.json" : ".cursor/mcp.json";
      const token = claude ? "${TOBAN_API_KEY}" : "${env:TOBAN_API_KEY}";
      const toban = {
        ...(claude && { type: "http" }),
        url: endpoint,
        headers: { Authorization: `Bearer ${token}` },
      };
      return {
        instruction: `Merge this entry into ${file} in your project. Keep any other servers you use.`,
        snippet: JSON.stringify({ mcpServers: { toban } }, null, 2),
      };
    }
    case "other":
      return {
        instruction: "Use Streamable HTTP at this address. Set the Authorization header to Bearer followed by a space and your API key in the client’s secret settings.",
        snippet: endpoint,
      };
  }
}

export function installCommand(agent: Agent) {
  const command = 'npx skills@1.13.1 add KumoHQ/kumo-toban --skill "toban-*"';
  return agent === "other" ? command : `${command} -a ${agent}`;
}

type StandupTarget = { _id: string; name: string };

export function standupPrompt(workspace: StandupTarget, project?: StandupTarget) {
  const focus = project ? `project ${JSON.stringify(project.name)} (project_id ${project._id}) in ` : "";
  return `Use toban-standup for ${focus}workspace ${JSON.stringify(workspace.name)} (workspace_id ${workspace._id}). Who’s up next on each open issue, and what’s blocked? Leave the board unchanged.`;
}

// Examples are safe to try before granting write access.
export const SKILLS = [
  ["toban-setup", "Preview a guide to this board’s workflow and handoffs."],
  ["toban-wayfinder", "What should we decide before adding scheduled reports?"],
  ["toban-spec", "Draft a spec for scheduled reports with acceptance criteria."],
  ["toban-to-cards", "Show the issues and dependencies for this spec before creating anything."],
  ["toban-triage", "Which incoming issues are ready, blocked or possible duplicates?"],
  ["toban-build", "Find the next unblocked issue and propose a plan. Stop before claiming it."],
  ["toban-qa", "Draft a test plan for the next issue awaiting QA."],
  ["toban-qa-fix", "Read the latest QA failure and suggest how to reproduce it."],
  ["toban-ship", "Check release readiness for the next milestone. Dry run only."],
  ["toban-standup", "What needs my attention in the current cycle?"],
  ["toban-handoff", "Summarize the current branch and the next step for another developer."],
  ["toban-sync", "Compare the board with merged PRs and preview corrections."],
] as const;
