/**
 * Run with: bun packages/backend/convex/attachments.test.ts
 * resolveStorageUrl turns a storage id into a URL only right after the upload,
 * and only for someone who can see the issue they name. Upload URLs, attachment lists and new attachments,
 * from the app and MCP, and upload links follow the private Team rule too,
 * and stored files over 100 MB, typeless or of a type that runs code in a
 * browser are refused.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";
import { sha256Hex } from "./lib/tokens";
import { MAX_ATTACHMENT_BYTES } from "./lib/uploads";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const [me, insider, outsider] = await Promise.all(["me", "insider", "outsider"].map(user));
  const workspace = async (slug: string, members: Id<"users">[]) => {
    const id = await ctx.db.insert("workspaces", { name: slug, slug, ownerId: me! });
    for (const userId of members) await ctx.db.insert("workspaceMembers", { workspaceId: id, userId, role: "member" });
    return id;
  };
  const ws = await workspace("main", [me!, insider!]);
  const elsewhere = await workspace("elsewhere", [outsider!]);
  const team = (workspaceId: Id<"workspaces">, name: string, isPrivate: boolean) =>
    ctx.db.insert("teams", { workspaceId, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 1 });
  const dev = await team(ws, "Dev", false);
  const secret = await team(ws, "Secret", true);
  const far = await team(elsewhere, "Far", false);
  await ctx.db.insert("teamMembers", { teamId: secret, userId: insider! });
  const issue = (workspaceId: Id<"workspaces">, identifier: string, teamId: Id<"teams">) =>
    ctx.db.insert("issues", {
      workspaceId, teamId, number: 1, identifier, title: identifier, status: "Todo", priority: "none", sortOrder: 1, creatorId: me!,
    });
  return {
    ws, me: me!, insider: insider!,
    dev1: await issue(ws, "DEV-1", dev),
    sec1: await issue(ws, "SECRET-1", secret),
    far1: await issue(elsewhere, "FAR-1", far),
    storageId: await ctx.storage.store(new Blob(["png bytes"], { type: "image/png" })),
  };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
const resolve = (caller: { mutation: typeof t.mutation }, issueId: Id<"issues">) =>
  caller.mutation(api.attachments.resolveStorageUrl, { storageId: ids.storageId, issueId });

await assert.rejects(resolve(t, ids.dev1), /Not authenticated/, "signed out: refused");
// @ts-expect-error the issue is required: without it, any signed-in user could ask
await assert.rejects(as("me").mutation(api.attachments.resolveStorageUrl, { storageId: ids.storageId }), /issueId/, "naming no issue: refused");
await assert.rejects(resolve(as("outsider"), ids.dev1), /Access denied/, "naming another workspace's issue: refused");
await assert.rejects(resolve(as("me"), ids.sec1), /Issue not found/, "a private Team's issue, not on the Team: refused");

const url = await resolve(as("me"), ids.dev1);
assert.match(url ?? "", /^https?:\/\//, "a member who sees the issue gets the URL of a fresh upload");
assert.equal(await resolve(as("insider"), ids.sec1), url, "and so does a member of the private Team");

// convex-test stamps _creationTime with Date.now(), so moving the clock on makes the file stale.
const realNow = Date.now;
Date.now = () => realNow() + 16 * 60 * 1000;
try {
  await assert.rejects(resolve(as("me"), ids.dev1), /File not found/, "uploaded over 15 minutes ago: refused, even with issue access");
  await assert.rejects(resolve(as("outsider"), ids.far1), /File not found/, "so another workspace can't read it through its own issue");
} finally {
  Date.now = realNow;
}

// ─── The private Team rule on upload URLs and attachments ─────────
const asMe = as("me");
const asInsider = as("insider");
const isUrl = /^https?:\/\//;
await assert.rejects(asMe.mutation(api.attachments.generateUploadUrl, { issueId: ids.sec1 }), /Issue not found/, "a private Team's issue, not on the Team: no upload URL");
assert.match(await asInsider.mutation(api.attachments.generateUploadUrl, { issueId: ids.sec1 }), isUrl, "a member of the private Team gets one");
assert.match(await asMe.mutation(api.attachments.generateUploadUrl, { issueId: ids.dev1 }), isUrl, "a public Team's issue: as before");

await t.run((ctx) =>
  ctx.db.insert("attachments", { issueId: ids.sec1, workspaceId: ids.ws, type: "file", name: "plans.pdf", storageId: ids.storageId, createdBy: ids.insider }),
);
await assert.rejects(asMe.query(api.attachments.listByIssue, { issueId: ids.sec1 }), /Issue not found/, "nor list its attachments");
assert.deepEqual((await asInsider.query(api.attachments.listByIssue, { issueId: ids.sec1 })).map((a) => a.name), ["plans.pdf"], "the Team member still can");
await assert.rejects(
  asMe.mutation(api.attachments.addFile, { issueId: ids.sec1, storageId: ids.storageId, name: "x.png", type: "image" }),
  /Issue not found/,
  "nor attach a file to it",
);

// The MCP and upload-link paths act on behalf of the key or link owner.
const mcpAttach = (createdBy: Id<"users">) =>
  t.mutation(internal.api.internal.createAttachmentRecord, { issueId: ids.sec1, type: "link", name: "spec", url: "https://example.com", createdBy });
await assert.rejects(mcpAttach(ids.me), /Issue not found/, "MCP add_attachment and add_link_attachment: refused outside the Team");
assert.ok(await mcpAttach(ids.insider), "and allowed for a Team member");
await assert.rejects(
  t.query(internal.api.internal.assertIssueVisible, { issueId: ids.sec1, userId: ids.me }),
  /Issue not found/,
  "MCP's check before it fetches or stores media",
);
assert.equal(await t.query(internal.api.internal.assertIssueVisible, { issueId: ids.dev1, userId: ids.me }), null, "which passes a public Team's issue");
const newLink = (createdBy: Id<"users">) =>
  t.mutation(internal.uploadLinks.createInternal, { tokenHash: `hash-${createdBy}`, issueId: ids.sec1, createdBy });
await assert.rejects(newLink(ids.me), /Issue not found/, "MCP create_upload_link: refused outside the Team");
assert.ok(await newLink(ids.insider), "and allowed for a Team member");

// ─── Upload limits, from the stored file, not what the client says ─
// An upload link takes only files stored after it was made, so make it first.
const token = "upload-token";
await t.mutation(internal.uploadLinks.createInternal, { tokenHash: await sha256Hex(token), issueId: ids.dev1, createdBy: ids.me });
const store = (blob: Blob) => t.run((ctx) => ctx.storage.store(blob));
const html = await store(new Blob(["<script>alert(1)</script>"], { type: "text/html" }));
const svg = await store(new Blob(["<svg onload='alert(1)'/>"], { type: "image/svg+xml" }));
const xhtml = await store(new Blob(["<html xmlns='http://www.w3.org/1999/xhtml'/>"], { type: "application/xhtml+xml" }));
const typeless = await store(new Blob(["<html><script>alert(1)</script></html>"]));
const huge = await store(new Blob([new Uint8Array(MAX_ATTACHMENT_BYTES + 1)], { type: "video/mp4" }));
const png = await store(new Blob(["png bytes"], { type: "image/png" }));
const inline = (storageId: Id<"_storage">) => asMe.mutation(api.attachments.resolveStorageUrl, { issueId: ids.dev1, storageId });
const notAllowed = /^This file type isn't allowed\.$/;
await assert.rejects(inline(html), { message: notAllowed }, "an HTML file gets no URL");
await assert.rejects(inline(svg), { message: notAllowed }, "nor does an SVG");
await assert.rejects(inline(xhtml), { message: notAllowed }, "nor XHTML");
// Served with no Content-Type and no nosniff, so a browser would sniff it as HTML.
await assert.rejects(inline(typeless), { message: notAllowed }, "nor a typeless file");
await assert.rejects(inline(huge), { message: /^Files can be up to 100 MB\.$/ }, "nor a file over 100 MB");
assert.match((await inline(png)) ?? "", isUrl, "a PNG still does");

// The client claims a small PNG every time: only the stored file counts.
const attach = (storageId: Id<"_storage">) =>
  asMe.mutation(api.attachments.addFile, { issueId: ids.dev1, storageId, name: "shot.png", type: "image", mimeType: "image/png", size: 10 });
await assert.rejects(attach(html), { message: notAllowed }, "addFile refuses an HTML file sent as a PNG");
await assert.rejects(attach(typeless), { message: notAllowed }, "and a typeless one");
await assert.rejects(attach(huge), /Files can be up to 100 MB/, "and a file over 100 MB sent as 10 bytes");
await attach(png);
assert.deepEqual(
  (await asMe.query(api.attachments.listByIssue, { issueId: ids.dev1 })).map(({ name, mimeType, size }) => ({ name, mimeType, size })),
  [{ name: "shot.png", mimeType: "image/png", size: 9 }],
  "only the PNG is attached, with its stored size",
);

// Upload links check the stored files the same way.
await assert.rejects(
  t.mutation(internal.uploadLinks.claimInternal, { token, storageIds: [png, html] }),
  { message: notAllowed },
  "an upload link refuses an HTML file, in words fit for a guest",
);
assert.equal(
  (await t.mutation(internal.uploadLinks.claimInternal, { token, storageIds: [png] })).files.length,
  1,
  "and still takes the PNG",
);

console.log("attachments: all passed");
