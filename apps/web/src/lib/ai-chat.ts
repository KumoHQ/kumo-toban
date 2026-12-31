import type { UIMessage } from "@convex-dev/agent/react";

type Part = UIMessage["parts"][number];
type Input = Record<string, unknown>;

const quoted = (value: unknown) => (typeof value === "string" && value ? ` for “${value}”` : "");
const named = (value: unknown, otherwise: string) => (typeof value === "string" && value ? value : otherwise);
const counted = (value: unknown, one: string, many: string) => (Array.isArray(value) ? `${value.length} ${value.length === 1 ? one : many}` : many);

/** What the AI does with each of its tools: while it does it, once it has, and to what. */
const TOOLS: Record<string, [doing: string, did: string, what: (input: Input) => string]> = {
  searchDocuments: ["Searching", "Searched", (i) => `documents${quoted(i.query)}`],
  searchIssues: ["Searching", "Searched", (i) => `issues${quoted(i.query)}`],
  searchCode: ["Searching", "Searched", (i) => `code${quoted(i.query)}`],
  getWorkspaceOverview: ["Reading", "Read", () => "the workspace overview"],
  getIssueDetails: ["Reading", "Read", (i) => named(i.identifier, "an issue")],
  getProjectDetails: ["Reading", "Read", (i) => `the project ${named(i.projectName, "")}`.trim()],
  listRepoFiles: ["Listing", "Listed", (i) => `the files in ${named(i.repoFullName, "a repository")}`],
  readFile: ["Reading", "Read", (i) => named(i.path, "a file")],
  updateIssueDescription: ["Updating", "Updated", () => "the description"],
  createSubIssues: ["Creating", "Created", (i) => counted(i.issues, "sub-issue", "sub-issues")],
  addChecklist: ["Adding", "Added", (i) => `the checklist ${named(i.name, "")}`.trim()],
  addComment: ["Adding", "Added", () => "a comment"],
};

/** One use of a tool, in words, or null when the part is something else. */
export function toolStep(part: Part): { text: string; state: "running" | "done" | "failed" } | null {
  if (part.type !== "dynamic-tool" && !part.type.startsWith("tool-")) return null;
  const tool = part as { type: string; toolName?: string; state: string; input?: Input; output?: unknown };
  const name = tool.toolName ?? tool.type.slice("tool-".length);
  const [doing, did, what] = TOOLS[name] ?? ["Using", "Used", () => name];
  const object = what(tool.input ?? {});
  // Most tools hand the AI what went wrong instead of throwing it.
  const isError = tool.state === "output-error" || (tool.output as { error?: unknown } | null | undefined)?.error !== undefined;
  if (isError) return { text: `${doing} ${object} didn’t work`, state: "failed" };
  if (tool.state === "output-available") return { text: `${did} ${object}`, state: "done" };
  return { text: `${doing} ${object}`, state: "running" };
}

/** By then `reapStuckRun` has marked an answer that never came as failed. */
const LONGEST_WAIT = 20 * 60_000;

/** What the AI is busy with, given the newest message. Null when it is not answering. */
export function busyWith(last: UIMessage | undefined, now: number): string | null {
  if (!last || now - last._creationTime > LONGEST_WAIT) return null;
  if (last.role !== "user" && last.status !== "pending" && last.status !== "streaming") return null;
  const part = last.role === "user" ? undefined : last.parts.at(-1);
  const step = part && toolStep(part);
  if (step?.state === "running") return step.text;
  return part?.type === "text" && part.text.trim() ? "Writing" : "Thinking";
}

type Node = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: Node[] };

/**
 * A rehype plugin that links the issue ids in an answer, except in code and in
 * links. `teamKeys` are the ones there are, so that "UTF-8" is not an issue.
 */
export function linkIssues({ slug, teamKeys }: { slug: string; teamKeys: string[] }) {
  const id = new RegExp(`\\b((?:${teamKeys.join("|")})-\\d+)\\b`);
  function walk(node: Node) {
    if (!node.children || ["a", "code", "pre"].includes(node.tagName ?? "")) return;
    node.children = node.children.flatMap((child): Node[] => {
      if (child.type !== "text") {
        walk(child);
        return [child];
      }
      // Split on a pattern with a group: every second piece is an id.
      return (child.value ?? "").split(id).map((piece, i) =>
        i % 2 ? { type: "element", tagName: "a", properties: { href: `/${slug}/issue/${piece}` }, children: [{ type: "text", value: piece }] } : { type: "text", value: piece },
      );
    });
  }
  return (tree: Node) => {
    if (teamKeys.length > 0) walk(tree);
  };
}
