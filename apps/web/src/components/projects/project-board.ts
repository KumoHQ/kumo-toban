/**
 * A project's board. Board columns are one team's workflow states,
 * and a project's issues can sit in several teams, so the board shows one
 * team at a time.
 */

export interface BoardTeam {
  teamId: string;
  teamName: string;
  count: number;
}

/** The teams the project's issues sit in, with their counts: biggest first, ties by name. */
export function boardTeams(issues: Array<{ teamId: string; teamName?: string }>): BoardTeam[] {
  const byTeam = new Map<string, BoardTeam>();
  for (const { teamId, teamName } of issues) {
    const team = byTeam.get(teamId) ?? { teamId, teamName: teamName ?? "", count: 0 };
    team.count += 1;
    byTeam.set(teamId, team);
  }
  return [...byTeam.values()].sort((a, b) => b.count - a.count || a.teamName.localeCompare(b.teamName));
}

/**
 * The team whose board opens: the URL's (a shared link), else the person's
 * last choice for this project, else the biggest. A team the project has no
 * issues in is skipped. Null when the project has no issues.
 */
export function pickBoardTeam(teams: BoardTeam[], urlTeam: string | null, remembered: string | null): string | null {
  const has = (id: string | null) => !!id && teams.some((t) => t.teamId === id);
  if (has(urlTeam)) return urlTeam;
  if (has(remembered)) return remembered;
  return teams[0]?.teamId ?? null;
}
