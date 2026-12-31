import { stripHtml } from "@/lib/issue-search";

export type DashboardSearchIssue = {
  identifier?: string;
  title?: string;
  description?: string | null;
  workspace?: { name?: string } | null;
  team?: { name?: string } | null;
  project?: { name?: string } | null;
};

/** Searches the issue's own text and the names of its workspace, team and project. Nothing typed matches all. */
export function matchesDashboardIssue(issue: DashboardSearchIssue, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    issue.identifier ?? "",
    issue.title ?? "",
    stripHtml(issue.description),
    issue.workspace?.name ?? "",
    issue.team?.name ?? "",
    issue.project?.name ?? "",
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

type Named = { _id: string; name: string };

/**
 * What the dashboard's issues can be filtered by, by name. It comes from the
 * issues, so a workspace kept off this person's dashboard is not offered.
 * Teams and milestones carry their workspace's name: "Website" alone does not
 * say whose.
 */
export function dashboardChoices(issues: { workspace: Named | null; team: Named | null; milestone: Named | null }[]) {
  const workspaces = new Map<string, Named>();
  const teams = new Map<string, Named>();
  const milestones = new Map<string, Named & { projectName: string }>();
  for (const { workspace, team, milestone } of issues) {
    const of = workspace?.name ?? "Unknown workspace";
    if (workspace) workspaces.set(workspace._id, { _id: workspace._id, name: of });
    if (team) teams.set(team._id, { _id: team._id, name: `${of} · ${team.name}` });
    if (milestone) milestones.set(milestone._id, { _id: milestone._id, name: milestone.name, projectName: of });
  }
  const byName = (a: Named, b: Named) => a.name.localeCompare(b.name);
  return {
    workspaces: [...workspaces.values()].sort(byName),
    teams: [...teams.values()].sort(byName),
    milestones: [...milestones.values()].sort((a, b) => a.projectName.localeCompare(b.projectName) || byName(a, b)),
  };
}
