/** Run with: bun apps/web/src/lib/notification-text.test.ts */
import assert from "node:assert/strict";
import { notificationText } from "@/lib/notification-text";

assert.equal(notificationText({ type: "commented" }), "commented");
assert.equal(notificationText({ type: "subscribed", data: { field: "status", handed: true } }), "handed this to you");
assert.equal(notificationText({ type: "subscribed", data: { field: "dueDate" } }), "changed the due date");
assert.equal(notificationText({ type: "subscribed" }), "made a change", "rows from before fields were recorded");
assert.equal(notificationText({ type: "assigned", data: { roles: ["designer", "qa"] } }), "assigned you as Designer and QA");
assert.equal(notificationText({ type: "assigned", data: { roles: ["gone"] } }), "assigned you", "a Role that no longer exists");
assert.equal(notificationText({ type: "assigned" }), "assigned you");
console.log("notification-text: ok");
