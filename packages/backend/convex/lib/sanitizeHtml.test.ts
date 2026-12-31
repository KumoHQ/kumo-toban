import { describe, expect, test } from "bun:test";
import { hasVisibleContent, sanitizeHtml } from "./sanitizeHtml";
import { mediaBlockHtml, mentionSpanHtml } from "./commentMedia";
import { ensureHtml } from "./markdown";
import { extractMentionedUserIds } from "./mentions";

/** Each input must come out exactly as it went in. */
const kept = (...html: string[]) => {
  for (const h of html) expect(sanitizeHtml(h)).toBe(h);
};

describe("sanitizeHtml: what an attacker sends is made harmless", () => {
  test("drops <script> and its body", () => {
    expect(sanitizeHtml(`<p>hi</p><script>alert(document.cookie)</script><p>bye</p>`)).toBe("<p>hi</p><p>bye</p>");
  });

  test("drops on* handlers", () => {
    expect(sanitizeHtml(`<img src="https://x.dev/a.png" onerror="alert(1)">`)).toBe(`<img src="https://x.dev/a.png">`);
    expect(sanitizeHtml(`<p onclick="alert(1)" onmouseover=alert(2)>p</p>`)).toBe("<p>p</p>");
  });

  test("drops javascript:, vbscript: and data: URLs, however they are spelled", () => {
    for (const url of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      " javascript:alert(1)",
      "java&#x09;script:alert(1)",
      "&#106;avascript:alert(1)",
      "vbscript:msgbox(1)",
      "data:text/html,<script>alert(1)</script>",
      "data:image/svg+xml,<svg onload=alert(1)>",
    ]) {
      expect(sanitizeHtml(`<a href="${url}">x</a>`)).toBe("<a href>x</a>");
      // An image left without a source would only leave a blank gap.
      expect(sanitizeHtml(`<p>a<img src="${url}" onerror="alert(1)">b</p>`)).toBe("<p>ab</p>");
    }
  });

  test("drops script-capable elements", () => {
    expect(sanitizeHtml(`<iframe src="https://evil.dev"></iframe><p>a</p>`)).toBe("<p>a</p>");
    expect(sanitizeHtml(`<object data="x.swf"></object><embed src="x.swf">`)).toBe("");
    expect(sanitizeHtml(`<form action="https://evil.dev"><input type="text" name="pw"><button>Go</button></form>`)).toBe("Go");
    expect(sanitizeHtml(`<svg><animate onbegin="alert(1)"/><script>alert(2)</script></svg>`)).toBe("");
    expect(sanitizeHtml(`<style>body{display:none}</style><p>a</p>`)).toBe("<p>a</p>");
  });

  test("keeps only the classes the app writes, so a comment can't cover the page", () => {
    expect(sanitizeHtml(`<a href="https://evil.dev" class="fixed inset-0 z-50 bg-white">Your session expired, log in</a>`)).toBe(
      `<a href="https://evil.dev">Your session expired, log in</a>`,
    );
    expect(sanitizeHtml(`<span class="fixed inset-0" data-type="mention" data-id="u1">@A</span>`)).toBe(`<span data-type="mention" data-id="u1">@A</span>`);
    expect(sanitizeHtml(`<img class="fixed inset-0 w-screen" src="https://x.dev/a.png">`)).toBe(`<img src="https://x.dev/a.png">`);
    expect(sanitizeHtml(`<div class="my-2 not-prose fixed">x</div><code class="language-ts fixed">y</code>`)).toBe("<div>x</div><code>y</code>");
    expect(sanitizeHtml(`<a class="file-attachment-chip" href="https://x.dev/f">f</a>`)).toBe(`<a class="file-attachment-chip" href="https://x.dev/f">f</a>`);
  });

  test("keeps only task-list checkboxes", () => {
    expect(sanitizeHtml(`<input type="password"><input type="submit" value="Go"><input>`)).toBe("");
    expect(sanitizeHtml(`<input type="checkbox" checked disabled autofocus onfocus="alert(1)">`)).toBe(`<input type="checkbox" checked disabled>`);
  });

  test("a repeated attribute can't slip past the tag rules: browsers use the first copy", () => {
    expect(sanitizeHtml(`<a href="https://x.dev" target="_blank" rel="opener" rel="noopener">x</a>`)).toBe(
      `<a href="https://x.dev" target="_blank" rel="noopener noreferrer">x</a>`,
    );
    expect(sanitizeHtml(`<a rel="noopener" target="_blank" rel="opener">x</a>`)).toBe(`<a rel="noopener" target="_blank">x</a>`);
    expect(sanitizeHtml(`<input type="text" type="checkbox"><input TYPE="checkbox" type="text" checked>`)).toBe(`<input type="checkbox" checked>`);
    expect(sanitizeHtml(`<img src="https://x.dev/a.png" src="javascript:alert(1)" alt="a" alt="b">`)).toBe(`<img src="https://x.dev/a.png" alt="a">`);
  });

  test("a link that opens a new tab gets noopener", () => {
    expect(sanitizeHtml(`<a href="https://x.dev" target="_blank">x</a>`)).toBe(`<a href="https://x.dev" target="_blank" rel="noopener noreferrer">x</a>`);
    expect(sanitizeHtml(`<a rel="nofollow" href="https://x.dev" target="_blank">x</a>`)).toBe(`<a rel="noopener noreferrer" href="https://x.dev" target="_blank">x</a>`);
    expect(sanitizeHtml(`<a href="https://x.dev" rel="nofollow">x</a>`)).toBe(`<a href="https://x.dev" rel="nofollow">x</a>`);
    // Matched by token, not substring.
    expect(sanitizeHtml(`<a target="_blank" rel="noopener-not">x</a>`)).toBe(`<a target="_blank" rel="noopener noreferrer">x</a>`);
  });

  test("keeps only harmless CSS", () => {
    expect(sanitizeHtml(`<span style="position: fixed; inset: 0; color: red">x</span>`)).toBe(`<span style="color:red;">x</span>`);
    expect(sanitizeHtml(`<span style="background: url(javascript:alert(1))">x</span>`)).toBe(`<span style>x</span>`);
  });

  test("markdown from the API can't smuggle HTML through ensureHtml", () => {
    const out = sanitizeHtml(ensureHtml("hello <img src=x onerror=alert(1)> [x](javascript:alert(1))"));
    expect(out).not.toContain("onerror");
    expect(out).not.toContain("javascript:");
  });
});

describe("sanitizeHtml: what the app writes is kept", () => {
  test("the web editor's mention keeps data-type directly before data-id", () => {
    const web =
      `<p><span class="bg-[var(--lozenge-inprogress-bg)] text-[var(--lozenge-inprogress-text)] rounded-sm px-1 py-0.5 font-medium text-sm" ` +
      `data-type="mention" data-id="k17abc" data-label="Ann Lee" data-mention-suggestion-char="@">@Ann Lee</span> please look</p>`;
    const shared = `<p>${mentionSpanHtml("k17def", "O'Neil & Co")}</p>`;
    kept(web, shared);
    expect(extractMentionedUserIds(sanitizeHtml(web + shared))).toEqual(["k17abc", "k17def"]);
  });

  test("MCP, upload-link and phone media blocks", () => {
    const url = "https://w.convex.cloud/api/storage/0f9e2c1a-1111-4b2c-9d3e-abcdefabcdef";
    kept(
      mediaBlockHtml(url, "shot.png", "image/png", 2048),
      mediaBlockHtml(url, "demo <1>.mp4", "video/mp4", 5_000_000),
      mediaBlockHtml(url, "spec.pdf", "application/pdf", 120_000),
    );
  });

  test("the web editor's video, file chip, image and link", () => {
    const url = "https://w.convex.cloud/api/storage/abc";
    kept(
      `<div data-file-name="demo.mp4" data-file-size="1234" data-mime-type="video/mp4" src="${url}" data-type="video-attachment" class="my-2 not-prose">` +
        `<video src="${url}" controls="true" preload="metadata" playsinline="true" class="w-full max-h-[320px] rounded-md bg-black object-contain"></video>` +
        `<a href="${url}" target="_blank" rel="noopener noreferrer" download="demo.mp4" class="mt-1 inline-block text-xs text-muted-foreground underline" data-mime-type="video/mp4">demo.mp4 (1.2 KB) — download</a></div>`,
      `<p><a href="${url}" data-file-name="spec.pdf" data-file-size="120000" data-mime-type="application/pdf" data-type="file-attachment" target="_blank" rel="noopener noreferrer" title="spec.pdf" class="file-attachment-chip">📄 spec.pdf (117.2 KB)</a></p>`,
      `<img class="rounded-md max-w-full h-auto" src="${url}" alt="shot.png">`,
      `<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com/a?b=1&amp;c=2">kumo</a> or <a href="mailto:hi@example.com">mail</a> or <a href="/w/issues">here</a></p>`,
    );
  });

  test("lists, task lists, code, quotes and marks", () => {
    kept(
      `<h1>T</h1><h2>a</h2><h3>b</h3><p>a<br>b</p><hr>`,
      `<ul><li><p>one</p></li></ul><ol start="3"><li><p>three</p></li></ol>`,
      `<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li>` +
        `<li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>todo</p></div></li></ul>`,
      `<pre><code class="language-ts">const a = 1 &lt; 2 &amp;&amp; b;</code></pre><p><code>x</code></p>`,
      `<blockquote><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s></p></blockquote>`,
    );
  });

  test("tables and text colour keep their CSS as the editor wrote it", () => {
    // Byte-identical, or every save of an unchanged description would differ from the editor's HTML.
    kept(
      `<table style="min-width: 50px"><colgroup><col style="min-width: 25px"><col style="width: 120px"></colgroup>` +
        `<tbody><tr><th colspan="1" rowspan="1"><p>h</p></th><td colspan="1" rowspan="1" colwidth="120"><p>c</p></td></tr></tbody></table>`,
      `<table style="width: 145px"><colgroup><col style="width: 120px"><col style="min-width: 25px"></colgroup><tbody><tr><td colspan="1" rowspan="1"><p>c</p></td></tr></tbody></table>`,
      `<p><span style="color: #958DF1">purple</span> <span style="color: rgb(149, 141, 241)">rgb</span></p>`,
    );
    // Rewritten only when a declaration goes.
    expect(sanitizeHtml(`<table style="min-width: 50px; position: fixed"></table>`)).toBe(`<table style="min-width:50px;"></table>`);
    expect(sanitizeHtml(`<span style="color: red; background: url(https://evil.dev/x.png">x</span>`)).toBe(`<span style="color:red;">x</span>`);
  });

  test("markdown from the API (ensureHtml) keeps its structure", () => {
    const out = sanitizeHtml(
      ensureHtml("## Plan\n\n- [x] done\n- [ ] next\n\n| a | b |\n|:-:|---|\n| 1 | 2 |\n\n~~old~~ `code`\n\n```js\nx()\n```"),
    );
    for (const part of [
      "<h2>Plan</h2>",
      `<input checked disabled type="checkbox">`,
      `<input disabled type="checkbox">`,
      `<th align="center">a</th>`,
      "<del>old</del>",
      "<code>code</code>",
      `<pre><code class="language-js">x()`,
    ]) {
      expect(out).toContain(part);
    }
  });

  test("the phone's comment HTML", () => {
    kept(`<p>Hi ${mentionSpanHtml("u1", "Ann")}<br>line &lt;two&gt;</p><p>next</p>`);
  });
});

describe("hasVisibleContent", () => {
  test("text, an image or a video counts; empty tags and whitespace don't", () => {
    for (const html of ["<p>hi</p>", `<p>${mentionSpanHtml("u1", "Ann")}</p>`, `<img src="https://x.dev/a.png">`, `<div data-type="video-attachment"><video src="https://x.dev/v.mp4"></video></div>`]) {
      expect(hasVisibleContent(html)).toBe(true);
    }
    for (const html of ["", "  ", "<p></p>", "<p> &nbsp; \u00a0</p><p><br></p>", `<ul data-type="taskList"><li><label><input type="checkbox"><span></span></label><div><p></p></div></li></ul>`]) {
      expect(hasVisibleContent(html)).toBe(false);
    }
  });
});
