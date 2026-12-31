/**
 * Run: bun apps/web/src/components/issues/comment-body.test.tsx
 * A stored comment renders without scripts or handlers, even one saved before
 * the backend sanitized on write; mentions and videos still render.
 */
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { mediaBlockHtml, mentionSpanHtml } from "@kumo-toban/backend/convex/lib/commentMedia";
import { CommentBody } from "./comment-body";

const render = (html: string) => renderToStaticMarkup(<CommentBody html={html} />);

const evil = render(
  `<p>hi<img src="x.png" onerror="alert(1)"><a href="javascript:alert(2)">x</a></p><script>alert(3)</script><iframe src="https://evil.dev"></iframe>`,
);
for (const bad of ["<script", "onerror", "javascript:", "<iframe"]) assert.ok(!evil.includes(bad), `${bad} in ${evil}`);
assert.ok(evil.includes("<p>hi"), evil);

// What the app writes renders unchanged: the phone's mention, MCP media, and the web editors' image, file chip, task list and table.
const url = "https://w.convex.cloud/api/storage/abc";
for (const html of [
  `<p>${mentionSpanHtml("u1", "Ann Lee")} see</p>`,
  mediaBlockHtml(url, "demo.mp4", "video/mp4", 1234),
  mediaBlockHtml(url, "shot.png", "image/png", 2048),
  mediaBlockHtml(url, "spec.pdf", "application/pdf", 120_000),
  `<img class="rounded-md max-w-full h-auto" src="${url}" alt="shot.png">`,
  `<p><a href="${url}" data-file-name="spec.pdf" data-file-size="120000" data-mime-type="application/pdf" data-type="file-attachment" target="_blank" rel="noopener noreferrer" title="spec.pdf" class="file-attachment-chip">📄 spec.pdf (117.2 KB)</a></p>`,
  `<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li></ul>`,
  `<table style="min-width: 50px"><colgroup><col style="min-width: 25px"><col style="width: 120px"></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>h</p></th><td colspan="1" rowspan="1" colwidth="120"><p>c</p></td></tr></tbody></table>`,
]) {
  const out = render(html);
  assert.equal(out, `<div class="prose prose-sm dark:prose-invert mt-1 max-w-none text-sm">${html}</div>`);
}

console.log("comment-body: passed");
