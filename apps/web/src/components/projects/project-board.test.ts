/**
 * Run with: bun apps/web/src/components/projects/project-board.test.ts
 * A project's board shows one team at a time: which teams, and which opens.
 */

import assert from "node:assert/strict";
import { boardTeams, pickBoardTeam } from "./project-board";

// 1. The project's teams with their issue counts, biggest first; ties by name.
const issuesAcrossTeams = [
  ...Array.from({ length: 3 }, () => ({ teamId: "dev", teamName: "Dev Team" })),
  ...Array.from({ length: 5 }, () => ({ teamId: "qa", teamName: "QA Team" })),
  ...Array.from({ length: 2 }, () => ({ teamId: "prod", teamName: "Product Team" })),
];
assert.deepEqual(boardTeams(issuesAcrossTeams), [
  { teamId: "qa", teamName: "QA Team", count: 5 },
  { teamId: "dev", teamName: "Dev Team", count: 3 },
  { teamId: "prod", teamName: "Product Team", count: 2 },
]);
assert.deepEqual(
  boardTeams([{ teamId: "z", teamName: "Zeta" }, { teamId: "a", teamName: "Alpha" }]).map((t) => t.teamId),
  ["a", "z"],
  "a tie goes by name",
);
assert.deepEqual(boardTeams([]), [], "a project with no issues has no teams");

// 2. Which team opens: the URL's, else the one remembered, else the biggest; only teams the project has issues in.
const teams = boardTeams(issuesAcrossTeams);
assert.equal(pickBoardTeam(teams, null, null), "qa", "the biggest by default");
assert.equal(pickBoardTeam(teams, "dev", "prod"), "dev", "a shared link wins");
assert.equal(pickBoardTeam(teams, null, "prod"), "prod", "then the person's last choice");
assert.equal(pickBoardTeam(teams, "design", "prod"), "prod", "a URL team with no issues here is ignored");
assert.equal(pickBoardTeam(teams, null, "design"), "qa", "so is a remembered one whose issues have all moved");
assert.equal(pickBoardTeam([], "dev", "dev"), null, "no issues, no board team");

console.log("project-board: all passed");
