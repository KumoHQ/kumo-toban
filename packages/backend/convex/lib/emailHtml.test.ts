/** Run: bun packages/backend/convex/lib/emailHtml.test.ts */
import assert from "node:assert/strict";

process.env.SITE_URL = "https://kumo.test/";
const { addedToWorkspaceEmail, invitationEmail, signInCodeEmail } = await import("./emailHtml");

// Anyone who can name a workspace can put text in an email Kumo sends.
const invitation = invitationEmail({ workspaceName: `<a href="https://evil.test">Acme</a>`, role: "admin", token: "abc", inviterName: `Maya "M" <Rao>` });
assert.ok(!invitation.html.includes("<a href=\"https://evil.test\""), "a workspace's name is text, not a link");
assert.ok(!invitation.html.includes("<Rao>"));
assert.ok(invitation.html.includes(`href="https://kumo.test/invite/abc"`));
assert.ok(invitation.html.includes("join as an admin"));
assert.equal(invitation.subject, `Maya "M" <Rao> invited you to <a href="https://evil.test">Acme</a> on Kumo Toban`, "a subject is plain text");

const added = addedToWorkspaceEmail({ workspaceName: "Acme", workspaceSlug: "acme", role: "member", inviterName: "Maya Rao" });
assert.ok(added.html.includes(`href="https://kumo.test/acme/my-issues"`));
assert.ok(added.html.includes("as a member"));

const code = signInCodeEmail("042137");
assert.equal(code.subject, "042137 is your Kumo Toban sign-in code");
assert.ok(code.html.includes(">042137<"));

console.log("ok");
