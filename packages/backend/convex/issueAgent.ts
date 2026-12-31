import { agentModel, contextHandler } from "./lib/llm";
import { Agent } from "@convex-dev/agent";

import { components } from "./_generated/api";

// ─── Agent Definition ──────────────────────────────────────────────────────

export const issueAgent = new Agent(components.agent, {
  name: "Issue Agent",
  languageModel: agentModel,
  contextHandler,
  instructions:
    "You are an AI development assistant integrated into the Kumo project management tool. " +
    "You help engineers write implementation plans, analyze code, create sub-issues, and add checklists. " +
    "Be specific and reference exact file paths when discussing code. " +
    "When writing implementation plans, structure them with clear steps, file references, and acceptance criteria.",
  maxSteps: 20,
});

// ─── System Prompt Builder ─────────────────────────────────────────────────

type IssueContext = {
  issue: {
    _id: string;
    identifier: string;
    title: string;
    description?: string;
    type: string;
    priority: string;
    status: string;
    workspaceId: string;
    teamId: string;
  };
  team: { name: string; identifier: string };
  assignees: {
    productLead: string | null;
    designer: string | null;
    developer: string | null;
    qa: string | null;
  };
  labels: string[];
  parentIssue: { identifier: string; title: string } | null;
  subIssues: { identifier: string; title: string; status: string }[];
  relatedIssues: ({
    identifier: string;
    title: string;
    type: string;
  } | null)[];
  checklists: {
    name: string;
    items: { text: string; completed: boolean }[];
  }[];
  project: { name: string; description?: string; status: string } | null;
  milestone: { name: string; targetDate?: number } | null;
  repos: {
    fullName: string;
    owner: string;
    name: string;
    language?: string;
    defaultBranch: string;
    description?: string;
  }[];
};

export function buildSystemPrompt(
  context: IssueContext,
  repoTrees: Record<string, string>,
): string {
  const lines: string[] = [];

  lines.push(
    `You are helping with issue ${context.issue.identifier}: "${context.issue.title}"`,
  );
  lines.push("");

  // Issue context
  lines.push("## Issue Context");
  lines.push(`- Type: ${context.issue.type}`);
  lines.push(`- Priority: ${context.issue.priority}`);
  lines.push(`- Status: ${context.issue.status}`);
  if (context.labels.length > 0) {
    lines.push(`- Labels: ${context.labels.join(", ")}`);
  }

  const assigneeEntries = Object.entries(context.assignees).filter(
    ([, v]) => v !== null,
  );
  if (assigneeEntries.length > 0) {
    lines.push(
      `- Assignees: ${assigneeEntries.map(([k, v]) => `${k}: ${v}`).join(", ")}`,
    );
  }

  if (context.issue.description) {
    lines.push("");
    lines.push("### Description");
    lines.push(context.issue.description);
  }
  lines.push("");

  // Relationships
  if (
    context.parentIssue ||
    context.subIssues.length > 0 ||
    context.relatedIssues.length > 0
  ) {
    lines.push("## Relationships");
    if (context.parentIssue) {
      lines.push(
        `- Parent: ${context.parentIssue.identifier}: "${context.parentIssue.title}"`,
      );
    }
    if (context.subIssues.length > 0) {
      lines.push("- Sub-issues:");
      for (const si of context.subIssues) {
        lines.push(`  - ${si.identifier}: "${si.title}" (${si.status})`);
      }
    }
    if (context.relatedIssues.length > 0) {
      lines.push("- Related:");
      for (const ri of context.relatedIssues) {
        if (ri)
          lines.push(`  - [${ri.type}] ${ri.identifier}: "${ri.title}"`);
      }
    }
    lines.push("");
  }

  // Checklists
  if (context.checklists.length > 0) {
    lines.push("## Existing Checklists");
    for (const cl of context.checklists) {
      lines.push(`### ${cl.name}`);
      for (const item of cl.items) {
        lines.push(`- [${item.completed ? "x" : " "}] ${item.text}`);
      }
    }
    lines.push("");
  }

  // Project context
  if (context.project) {
    lines.push("## Project Context");
    lines.push(
      `- Project: ${context.project.name} (${context.project.status})`,
    );
    if (context.project.description) {
      lines.push(`- Description: ${context.project.description}`);
    }
    if (context.milestone) {
      lines.push(`- Milestone: ${context.milestone.name}`);
      if (context.milestone.targetDate) {
        lines.push(
          `- Target: ${new Date(context.milestone.targetDate).toLocaleDateString()}`,
        );
      }
    }
    lines.push("");
  }

  // Team
  lines.push("## Team");
  lines.push(`- ${context.team.name} (${context.team.identifier})`);
  lines.push("");

  // Repos
  if (context.repos.length > 0) {
    lines.push("## Connected Repositories");
    for (const repo of context.repos) {
      lines.push(
        `### ${repo.fullName}${repo.language ? ` (${repo.language})` : ""}`,
      );
      if (repo.description) lines.push(`${repo.description}`);
      lines.push(`Default branch: ${repo.defaultBranch}`);
      if (repoTrees[repo.fullName]) {
        lines.push("```");
        lines.push(repoTrees[repo.fullName]);
        lines.push("```");
      }
      lines.push("");
    }
  }

  // Tool instructions
  lines.push("## Available Actions");
  lines.push(
    "You can use tools to read code from the connected repositories, " +
      "update this issue's description, create sub-issues, and add checklists. " +
      "When creating implementation plans, use the code reading tools to understand the " +
      "existing codebase structure and reference specific files in your plan.",
  );

  return lines.join("\n");
}

// ─── GitHub API Helper ─────────────────────────────────────────────────────

const GITHUB_API = "https://api.github.com";

export async function githubApiFetch<T>(
  path: string,
  token: string,
): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub API error (${res.status}): ${body}`);
  }

  return res.json() as Promise<T>;
}

/**
 * The API path of a file in a connected repo. The AI picks `path`, and `..`
 * would lead to another repo that the token can read.
 */
export function repoFilePath(repoFullName: string, path: string): string {
  const parts = path.split("/").filter((part) => part && part !== ".");
  if (parts.includes("..")) throw new Error(`Not a path in ${repoFullName}: ${path}`);
  return `/repos/${repoFullName}/contents/${parts.map(encodeURIComponent).join("/")}`;
}

/**
 * Code in `repos` that matches `query`. The query is the AI's and can name a
 * repo itself, so what comes back is checked as well.
 */
export async function searchRepoCode(query: string, repos: string[], token: string) {
  type SearchResult = { items: { name: string; path: string; repository: { full_name: string } }[] };
  const q = [query, ...repos.map((repo) => `repo:${repo}`)].join(" ");
  const { items } = await githubApiFetch<SearchResult>(`/search/code?q=${encodeURIComponent(q)}&per_page=10`, token);
  const connected = new Set(repos.map((repo) => repo.toLowerCase()));
  return items
    .filter((item) => connected.has(item.repository.full_name.toLowerCase()))
    .map((item) => ({ path: item.path, name: item.name, repo: item.repository.full_name }));
}
