/** Run: bun apps/web/src/lib/demo-issues.test.ts */
import assert from "node:assert/strict";
import { DEMO_ISSUES, DEMO_STATES, demoCrew, demoStory, holderIn } from "@/lib/demo-issues";
import { nextHandoff } from "@/lib/handoff";

const lines = (id: string, status?: string) => {
  const issue = DEMO_ISSUES.find((i) => i.id === id)!;
  return demoStory({ ...issue, status: status ?? issue.status });
};

const inProgress = lines("APP-52");
assert.deepEqual(inProgress.changes.map((c) => `${c.actor} ${c.text}`), ["Maya Rao handed this to Ines Costa (In Design)", "Ines Costa handed this to Tomas Berg (In Progress)"]);
assert.deepEqual([...inProgress.stageOf.values()], ["past", "past", "now", "next"]);
assert.equal(holderIn(inProgress.crew)?.name, "Tomas Berg");

const done = lines("APP-52", "Done");
assert.equal(done.changes.at(-1)?.text, "moved this from In QA to Done");
assert.equal(holderIn(done.crew), null, "nobody has a finished issue");

// Every sample can be handed on until it is done, and each step can be drawn.
for (const issue of DEMO_ISSUES) {
  for (let status = issue.status, steps = 0; status !== "Done"; steps++) {
    assert.ok(steps < DEMO_STATES.length);
    status = nextHandoff(DEMO_STATES, status)!.name;
    demoStory({ ...issue, status });
  }
  if (issue.status !== "Done") assert.ok(holderIn(demoCrew(issue)), `${issue.id} is with somebody`);
}

console.log("ok");
