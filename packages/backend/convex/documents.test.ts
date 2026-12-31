/**
 * Run with: bun packages/backend/convex/documents.test.ts
 * Who may add, rename and delete documents. Every action is public, so
 * these are the only checks there are. Google Drive is faked.
 */

import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "robot@test.dev";
process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
}).privateKey;
const drive: string[] = [];
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const path = new URL(String(url)).pathname;
  if (path !== "/token") drive.push(`${init?.method ?? "GET"} ${path}`);
  return Response.json({ access_token: "x", expires_in: 3600, id: "new", mimeType: "text/plain", webViewLink: "https://drive.test/new" });
}) as typeof fetch;

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const [member, viewer, stranger] = [await user("member"), await user("viewer"), await user("stranger")];
  const workspace = (slug: string) => ctx.db.insert("workspaces", { name: slug, slug, ownerId: member, driveFolderId: `root-${slug}` });
  const [ws, far] = [await workspace("ws"), await workspace("far")];
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: member, role: "member" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: viewer, role: "viewer" });
  await ctx.db.insert("workspaceMembers", { workspaceId: far, userId: stranger, role: "admin" });
  const folder = await ctx.db.insert("documentFolders", { workspaceId: ws, name: "Specs", driveId: "folder", createdBy: member });
  const document = await ctx.db.insert("documents", {
    workspaceId: ws, folderId: folder, name: "Plan", mimeType: "text/plain", driveId: "file", driveUrl: "https://drive.test/file", createdBy: member,
  });
  return { ws, far, folder, document };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });

const { ws: workspaceId, folder: folderId, document: documentId } = ids;
const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["text"])));
type Caller = Pick<typeof t, "action">;
const edits: Record<string, (who: Caller) => Promise<unknown>> = {
  createFolder: (who) => who.action(api.documentActions.createFolder, { workspaceId, name: "New" }),
  createDocument: (who) => who.action(api.documentActions.createDocument, { workspaceId, name: "New", type: "document" }),
  uploadDocument: (who) => who.action(api.documentActions.uploadDocument, { workspaceId, name: "New", mimeType: "text/plain", storageId }),
  renameDocument: (who) => who.action(api.documentActions.renameDocument, { documentId, name: "Renamed" }),
  renameFolder: (who) => who.action(api.documentActions.renameFolder, { folderId, name: "Renamed" }),
  deleteDocument: (who) => who.action(api.documentActions.deleteDocument, { documentId }),
  deleteFolder: (who) => who.action(api.documentActions.deleteFolder, { folderId }),
};

// Nobody signed in, someone from another workspace and a viewer all change nothing, in Drive or here.
for (const [name, edit] of Object.entries(edits)) {
  await assert.rejects(edit(t), /Not authenticated/, `${name}, signed out`);
  await assert.rejects(edit(as("stranger")), /Access denied/, `${name}, stranger`);
  await assert.rejects(edit(as("viewer")), /Insufficient permissions/, `${name}, viewer`);
}
assert.deepEqual(drive, []);

// A viewer can find a file, with its link.
const [listed] = await as("viewer").query(api.documents.list, { workspaceId, folderId });
assert.deepEqual([listed!.driveUrl, listed!.creator!.name], ["https://drive.test/file", "member"]);
const [specs] = await as("viewer").query(api.documentFolders.list, { workspaceId });
assert.equal(specs!.documentCount, 1);
await assert.rejects(as("stranger").query(api.documents.list, { workspaceId, folderId }), /Access denied/);

// Two first files at once end up in one folder.
assert.equal(await t.mutation(internal.documents.setWorkspaceDriveFolderId, { workspaceId, driveFolderId: "second" }), "root-ws");

// Another workspace's folder is neither listed nor written to.
const inFar = { workspaceId: ids.far, folderId };
assert.deepEqual(await as("stranger").query(api.documents.list, inFar), []);
await assert.rejects(as("stranger").action(api.documentActions.createDocument, { ...inFar, name: "x", type: "document" }), /Folder not found/);

// A member can do all of it, and a rename reaches Drive as well as the list.
drive.length = 0;
await edits.renameFolder!(as("member"));
await edits.renameDocument!(as("member"));
assert.deepEqual(drive, ["PATCH /drive/v3/files/folder", "PATCH /drive/v3/files/file"]);
assert.equal((await as("member").query(api.documentFolders.list, { workspaceId }))[0]!.name, "Renamed");
assert.equal((await as("member").query(api.documents.list, { workspaceId, folderId }))[0]!.name, "Renamed");
await edits.createDocument!(as("member"));
await edits.uploadDocument!(as("member"));
await edits.deleteFolder!(as("member"));
assert.equal(await t.run((ctx) => ctx.db.get(documentId)), null);
assert.equal((await as("member").query(api.documents.list, { workspaceId })).length, 2);

assert.equal(await as("viewer").query(api.documents.isDriveConnected, {}), true);
delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
assert.equal(await as("viewer").query(api.documents.isDriveConnected, {}), false);

console.log("documents.test.ts: all assertions passed");
process.exit(0);
