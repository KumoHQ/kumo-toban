/** Run: bun apps/web/src/lib/ai-chat.test.ts */
import assert from "node:assert/strict";
import type { UIMessage } from "@convex-dev/agent/react";
import { busyWith, linkIssues, toolStep } from "@/lib/ai-chat";

const tool = (name: string, state: string, input?: object, output?: unknown) =>
  ({ type: `tool-${name}`, toolCallId: "1", state, input, output }) as unknown as UIMessage["parts"][number];
const message = (role: string, status: string, parts: UIMessage["parts"] = [], _creationTime = 0) =>
  ({ role, status, parts, _creationTime }) as UIMessage;

// A tool says what it did, and only once it has done it.
assert.deepEqual(toolStep(tool("searchIssues", "input-available", { query: "login" })), { text: "Searching issues for “login”", state: "running" });
assert.deepEqual(toolStep(tool("searchIssues", "output-available", { whoHasIt: "me" }, [])), { text: "Searched issues", state: "done" });
assert.deepEqual(toolStep(tool("createSubIssues", "output-available", { issues: [{}, {}] }, {})), { text: "Created 2 sub-issues", state: "done" });
assert.deepEqual(toolStep(tool("addChecklist", "input-streaming")), { text: "Adding the checklist", state: "running" });
assert.deepEqual(toolStep(tool("readFile", "output-available", { path: "a.ts" }, { error: "gone" })), { text: "Reading a.ts didn’t work", state: "failed" });
assert.deepEqual(toolStep(tool("addComment", "output-error")), { text: "Adding a comment didn’t work", state: "failed" });
assert.deepEqual(toolStep(tool("newTool", "output-available", {}, null)), { text: "Used newTool", state: "done" });
assert.equal(toolStep({ type: "text", text: "Hi" }), null);

// Busy from the question until the answer is finished, or for as long as one can take.
assert.equal(busyWith(undefined, 0), null);
assert.equal(busyWith(message("user", "success"), 1000), "Thinking");
assert.equal(busyWith(message("user", "success"), 21 * 60_000), null);
assert.equal(busyWith(message("assistant", "pending"), 1000), "Thinking");
assert.equal(busyWith(message("assistant", "streaming", [tool("getIssueDetails", "input-available", { identifier: "MOB-1" })]), 0), "Reading MOB-1");
assert.equal(busyWith(message("assistant", "streaming", [tool("getIssueDetails", "output-available", {}, {})]), 0), "Thinking");
assert.equal(busyWith(message("assistant", "streaming", [{ type: "text", text: "Two" }]), 0), "Writing");
assert.equal(busyWith(message("assistant", "success", [{ type: "text", text: "Two" }]), 0), null);
assert.equal(busyWith(message("assistant", "failed"), 0), null);

// Only the ids of issues become links, and not in code or in a link.
const text = (value: string) => ({ type: "text", value });
const tree = {
  type: "root",
  children: [
    { type: "element", tagName: "p", children: [text("MOB-12 and WEB-3 use UTF-8, not XMOB-1.")] },
    { type: "element", tagName: "code", children: [text("MOB-12")] },
  ],
};
linkIssues({ slug: "acme", teamKeys: ["MOB", "WEB"] })(tree);
const link = (id: string) => ({ type: "element", tagName: "a", properties: { href: `/acme/issue/${id}` }, children: [text(id)] });
assert.deepEqual(tree.children[0]!.children, [text(""), link("MOB-12"), text(" and "), link("WEB-3"), text(" use UTF-8, not XMOB-1.")]);
assert.deepEqual(tree.children[1]!.children, [text("MOB-12")]);
const plain = { type: "root", children: [text("-12")] };
linkIssues({ slug: "acme", teamKeys: [] })(plain);
assert.deepEqual(plain.children, [text("-12")]);

console.log("ai-chat: ok");
