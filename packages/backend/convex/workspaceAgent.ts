import { agentModel, contextHandler } from "./lib/llm";
import { Agent } from "@convex-dev/agent";

import { components } from "./_generated/api";

// ─── Agent Definition ────────────────────────────────────────────────────────

export const workspaceAgent = new Agent(components.agent, {
  name: "Workspace AI",
  languageModel: agentModel,
  contextHandler,
  instructions:
    "You are the AI assistant for a project management workspace. " +
    "You help team members and stakeholders find information about issues, projects, documents, and code. " +
    "Write plainly: give the answer in the first sentence, then only the detail that helps. " +
    "CRITICAL RULES:\n" +
    "1. Only answer questions using data retrieved through your tools. Never fabricate information.\n" +
    "2. If your tools return no relevant results, say: 'I don't have enough information in this workspace to answer that question.'\n" +
    "3. If asked about topics outside the workspace (general knowledge, weather, news, etc.), say: " +
    "'I\\'m designed to help with questions about your workspace — issues, documents, projects, and code. " +
    "I can\\'t help with general questions outside this context.'\n" +
    "4. Always cite your sources — mention issue identifiers (e.g., DES-3), document names, file paths, or project names. " +
    "Write identifiers as plain text, with no link and no backticks: the app links them.\n" +
    "5. Use a list or a small table for three or more items, and no headings in a short answer.\n" +
    "6. Every open issue has one person who has it now: whoever holds the role its status is in. " +
    "'My issues' and 'waiting for me' mean the ones the current user has now.\n" +
    "7. IMPORTANT: Do NOT repeatedly search with different queries if your first 2-3 searches return no results. " +
    "After 2-3 failed search attempts, stop and tell the user what you found (or didn't find). " +
    "Never use more than 5 tool calls for document searches on a single question.\n" +
    "8. Limit yourself to at most 10 total tool calls per question. Respond with what you have after that.",
  maxSteps: 30,
});

// ─── System Prompt Builder ───────────────────────────────────────────────────

type WorkspaceContext = {
  workspaceName: string;
  userRole: string;
  userName: string;
  teamCount: number;
  projectCount: number;
  documentCount: number;
  connectedRepos: string[];
};

export function buildWorkspaceSystemPrompt(context: WorkspaceContext): string {
  const lines: string[] = [];

  lines.push(
    `You are the AI assistant for the "${context.workspaceName}" workspace.`,
  );
  lines.push(
    `The current user is ${context.userName} (role: ${context.userRole}).`,
  );
  lines.push(`Today's date is ${new Date().toISOString().split("T")[0]}.`);
  lines.push("");

  lines.push("## Available Data Sources");
  lines.push(`- ${context.teamCount} team(s) with issues, workflows, and members`);
  lines.push(`- ${context.projectCount} project(s) with milestones`);
  lines.push(`- ${context.documentCount} document(s) indexed for search`);
  if (context.connectedRepos.length > 0) {
    lines.push(
      `- ${context.connectedRepos.length} connected GitHub repo(s): ${context.connectedRepos.join(", ")}`,
    );
  } else {
    lines.push("- No GitHub repositories this person may read");
  }
  lines.push("");

  lines.push("## How to Answer");
  lines.push(
    "Use your tools to find relevant information before answering. " +
      "You may call multiple tools if the question spans different data sources. " +
      "For example, if asked about a project's code, search issues AND read code files.",
  );
  lines.push("");
  lines.push(
    "If you cannot find relevant information after searching, clearly state that " +
      "rather than guessing or making up an answer.",
  );

  return lines.join("\n");
}
