/** Run: bun apps/web/src/components/issues/issue-ads.test.ts */
import assert from "node:assert/strict";
import { inListOrder, isInTab, statusMarkKind, type IssueTab, type StatusMarkKind, type WorkflowState } from "@/components/issues/issue-ads";

assert.equal(statusMarkKind({ type: "unstarted" }), "backlog", "nobody has it yet");
assert.equal(statusMarkKind({ type: "unstarted", role: "productLead" }), "todo");
assert.equal(statusMarkKind({ type: "started", role: "designer" }), "design");
assert.equal(statusMarkKind({ type: "started", role: "developer" }), "progress");
assert.equal(statusMarkKind({ type: "started", role: "qa" }), "qa");
assert.equal(statusMarkKind({ type: "started" }), "progress");
assert.equal(statusMarkKind({ type: "completed", role: "qa" }), "done");
assert.equal(statusMarkKind({ type: "cancelled" }), "canceled");
assert.equal(statusMarkKind({}), "todo", "a state that was renamed or removed");

const states: WorkflowState[] = [
  { name: "Backlog", type: "unstarted" },
  { name: "Todo", type: "unstarted", role: "productLead" },
  { name: "In Design", type: "started", role: "designer" },
  { name: "In QA", type: "started", role: "qa" },
  { name: "Done", type: "completed" },
  { name: "Canceled", type: "cancelled" },
];
assert.deepEqual(inListOrder(states).map((s) => s.name), ["In Design", "In QA", "Todo", "Backlog", "Done", "Canceled"]);

const onTab = (tab: IssueTab, also?: StatusMarkKind[]) => states.filter((s) => isInTab(s, tab, also)).map((s) => s.name);
assert.deepEqual(onTab("active"), ["Todo", "In Design", "In QA"]);
assert.deepEqual(onTab("active", ["done"]), ["Todo", "In Design", "In QA", "Done"]);
assert.deepEqual(onTab("backlog", ["done"]), ["Backlog"], "only Active takes more");
assert.equal(onTab("all").length, states.length);
assert.equal(isInTab({}, "active"), true, "an issue whose state was renamed or removed is not lost");
console.log("issue-ads: passed");
