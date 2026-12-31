/**
 * Run with: bun packages/backend/convex/lib/commentMedia.test.ts
 * Inline comment media (same HTML as editor uploads) and fetching media by URL.
 */

import assert from "node:assert/strict";
import { fetchPublic, mediaBlockHtml, mentionSpanHtml, directDownloadUrl, urlFetchProblem, fileNameFromUrl, mimeFromContentType, slackFileId, slackMessageRef } from "./commentMedia";
import { extractMentionedUserIds } from "./mentions";

// 1. Media HTML is unchanged by the move: image, video player, file chip.
assert.equal(mediaBlockHtml("https://s/x.png", "a<b>.png", "image/png", 10), '<img src="https://s/x.png" alt="a&lt;b&gt;.png">');
assert.match(mediaBlockHtml("https://s/v.mp4", "v.mp4", "video/mp4", 2048), /data-type="video-attachment"[\s\S]*v\.mp4 \(2\.0 KB\) — download/);
assert.match(mediaBlockHtml("https://s/f.pdf", "f.pdf", "application/pdf", 3 * 1024 * 1024), /data-type="file-attachment"[\s\S]*f\.pdf \(3\.0 MB\)/);
// The MIME type comes from MCP callers and upload Content-Type headers: escaped like every other value.
for (const mime of ['video/mp4" onmouseover="alert(1)" x="', 'application/pdf" onclick="alert(1)']) {
  const html = mediaBlockHtml("https://s/f", "f", mime, 1);
  assert.doesNotMatch(html, /" on[a-z]+="/, html);
  assert.ok(html.includes(`data-mime-type="${mime.replaceAll('"', "&quot;")}"`), html);
}

// 2. Share links become direct downloads; other URLs pass through.
assert.equal(
  directDownloadUrl("https://drive.google.com/file/d/1AbC_d-9/view?usp=sharing"),
  "https://drive.google.com/uc?export=download&id=1AbC_d-9",
);
assert.equal(directDownloadUrl("https://drive.google.com/open?id=1AbC"), "https://drive.google.com/uc?export=download&id=1AbC");
assert.equal(directDownloadUrl("https://www.dropbox.com/scl/fi/x/shot.png?rlkey=k&dl=0"), "https://www.dropbox.com/scl/fi/x/shot.png?rlkey=k&dl=1");
assert.equal(directDownloadUrl("https://notdropbox.com/x?dl=0"), "https://notdropbox.com/x?dl=0", "another site whose name ends the same");
assert.equal(directDownloadUrl("https://cdn.example.com/a.png"), "https://cdn.example.com/a.png");

// 3. Only public http(s) URLs are fetched.
assert.equal(urlFetchProblem("https://cdn.example.com/a.png"), null);
assert.equal(urlFetchProblem("https://fdcdn.example.com/a.png"), null);
assert.ok(urlFetchProblem("http://[fd00::1]/a"));
for (const ok of ["http://10.example.com/a", "http://172.15.0.1/a", "http://172.32.0.1/a", "http://100.63.0.1/a", "http://8.8.8.8/a", "http://[2606:4700::1111]/a", "http://[3fff::1]/a"]) assert.equal(urlFetchProblem(ok), null, ok);
for (const bad of ["ftp://x/a.png", "file:///etc/passwd", "not a url", "http://localhost:3000/a", "http://127.0.0.1/a", "http://10.1.2.3/a", "http://192.168.0.5/a", "http://172.16.0.1/a", "http://169.254.169.254/latest", "http://[::1]/a", "http://printer.local/a", "http://db.internal/a", "http://mail:8025/a", "http://localhost./a", "http://2130706433/a", "http://[::ffff:127.0.0.1]/a", "http://100.64.0.1/a", "http://198.18.0.1/a", "http://192.0.0.8/a", "http://224.0.0.1/a", "http://255.255.255.255/a", "http://[64:ff9b::a00:1]/a", "http://[2002:a00:1::]/a", "http://[fe80::1]/a"]) {
  assert.ok(urlFetchProblem(bad), bad);
}

// 3b. Nor what a public name points at, or a public page redirects to.
{
  const pages: Record<string, string | null> = {
    "https://cdn.example.com/a.png": null,
    "https://short.example.com/1": "https://cdn.example.com/a.png",
    "https://short.example.com/2": "http://mail:8025/api/v1/messages",
    "https://short.example.com/3": "https://sneaky.example.com/a",
    "https://short.example.com/4": "/4",
  };
  const asked: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(url);
    assert.equal(init?.redirect, "manual");
    const to = pages[url];
    return to ? new Response(null, { status: 302, headers: { location: to } }) : new Response("png");
  }) as typeof fetch;
  const addressesOf = async (host: string) => (host === "sneaky.example.com" ? ["203.0.113.7", "172.18.0.4"] : ["203.0.113.7"]);
  try {
    assert.equal(await (await fetchPublic("https://short.example.com/1", addressesOf)).text(), "png", "follows a redirect");
    asked.length = 0;
    await assert.rejects(fetchPublic("https://sneaky.example.com/a", addressesOf), /private/);
    assert.deepEqual(asked, [], "a name that points inside is never asked");
    for (const n of [2, 3]) await assert.rejects(fetchPublic(`https://short.example.com/${n}`, addressesOf), /private/);
    assert.deepEqual(asked, ["https://short.example.com/2", "https://short.example.com/3"], "nor is the page a redirect points at");
    await assert.rejects(fetchPublic("https://short.example.com/4", addressesOf), /redirects/);
    await assert.rejects(fetchPublic("https://cdn.example.com/a.png", async () => []), /private/, "a name with no address");
  } finally {
    globalThis.fetch = realFetch;
  }
}

// 4. A name and type when the caller gives none.
assert.equal(fileNameFromUrl("https://cdn.example.com/shots/bug%20one.png?x=1"), "bug one.png");
assert.equal(fileNameFromUrl("https://cdn.example.com/"), "file");
assert.equal(mimeFromContentType("image/png; charset=binary"), "image/png");
assert.equal(mimeFromContentType(null), null);

// 5. Slack file links name the file Kumo fetches with its own Slack token.
assert.equal(slackFileId("https://acme.slack.com/files/U04ABCDEF/F09XYZ12345/screenshot.png"), "F09XYZ12345");
assert.equal(slackFileId("https://files.slack.com/files-pri/T01ABCDEF-F09XYZ12345/screenshot.png"), "F09XYZ12345");
assert.equal(slackFileId("https://files.slack.com/files-pri/T01ABCDEF-F09XYZ12345/download/screenshot.png"), "F09XYZ12345");
assert.equal(slackFileId("https://files.slack.com/files-tmb/T01ABCDEF-F09XYZ12345-abc123/shot_720.png"), "F09XYZ12345");
assert.equal(slackFileId("https://cdn.example.com/files/U1/F09XYZ12345/a.png"), null, "not Slack");
assert.equal(slackFileId("https://evil.com/?x=acme.slack.com/files/U1/F09XYZ12345/a.png"), null, "Slack only in the query");
assert.equal(slackFileId("https://acme.slack.com/archives/C01/p123"), null, "a message link, not a file");

// 6. A Slack message link names the message whose file Kumo fetches.
assert.deepEqual(slackMessageRef("https://acme.slack.com/archives/C01EXAMPLE1/p1792161484522449"), { channel: "C01EXAMPLE1", ts: "1792161484.522449" });
assert.deepEqual(
  slackMessageRef("https://acme.slack.com/archives/C01EXAMPLE1/p1792161484522449?thread_ts=1792160000.000100&cid=C01EXAMPLE1"),
  { channel: "C01EXAMPLE1", ts: "1792161484.522449" },
  "a thread reply: its own ts",
);
assert.deepEqual(slackMessageRef("https://x.slack.com/archives/G01PRIVATE/p1792161484000001"), { channel: "G01PRIVATE", ts: "1792161484.000001" });
assert.equal(slackMessageRef("https://x.slack.com/archives/C01EXAMPLE1"), null, "a channel, not a message");
assert.equal(slackMessageRef("https://x.slack.com/files/U1/F09XYZ12345/a.png"), null, "a file link");
assert.equal(slackMessageRef("https://example.com/archives/C01EXAMPLE1/p1792161484522449"), null, "not Slack");

// 7. The mention span is the one the server reads back: a mention that
// extractMentionedUserIds misses would never notify.
assert.deepEqual(extractMentionedUserIds(mentionSpanHtml("k57abc123", 'Ann "A" <ops>')), ["k57abc123"]);
assert.equal(
  mentionSpanHtml("k57abc123", 'Ann "A" <ops>'),
  '<span data-type="mention" data-id="k57abc123" data-label="Ann &quot;A&quot; &lt;ops&gt;">@Ann &quot;A&quot; &lt;ops&gt;</span>',
  "the name is escaped in the label and the text",
);

console.log("commentMedia: all passed");
