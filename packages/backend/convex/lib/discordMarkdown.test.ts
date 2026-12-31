/**
 * Run with: bun packages/backend/convex/lib/discordMarkdown.test.ts
 * Comment HTML (Tiptap, or marked output from MCP markdown) → Discord markdown.
 */

import assert from "node:assert/strict";
import { htmlToDiscordMarkdown as md } from "./discordMarkdown";

// 1. Entities decode, after tags are gone (so a decoded "<" is kept as text).
assert.equal(
  md("<p>show &#39;Pending&#39; not &quot;Created&quot; &amp; 1 &lt; 2&nbsp;ok &#x2192; &#8594;</p>"),
  "show 'Pending' not \"Created\" & 1 < 2 ok → →",
);
assert.equal(md("<p>&lt;b&gt;literal&lt;/b&gt;</p>"), "<b>literal</b>");

// 2. Blocks keep their breaks: paragraphs, <br>, headings.
assert.equal(md("<p>Env: staging</p><p>Precondition: new customer</p>"), "Env: staging\n\nPrecondition: new customer");
assert.equal(md("<p>line one<br>line two<br/>line three</p>"), "line one\nline two\nline three");
assert.equal(md("<h2>Steps</h2><p>A) order</p>"), "## Steps\n\nA) order");

// 3. Lists: bullets and numbers, one per line.
assert.equal(md("<ul><li><p>A: orders</p></li><li>B: admin</li></ul>"), "- A: orders\n- B: admin");
assert.equal(md("<ol><li>first</li><li>second</li></ol><p>after</p>"), "1. first\n2. second\n\nafter");

// 4. Inline marks and links.
assert.equal(
  md('<p><strong>FAIL</strong> — <em>ST-01</em> <code>total()</code> <s>old</s> <a href="https://x.co/a">spec</a></p>'),
  "**FAIL** — *ST-01* `total()` ~~old~~ [spec](https://x.co/a)",
);

assert.equal(md('<p><a href="mailto:a@b.co">a@b.co</a> <a href="https://x.co">https://x.co</a></p>'), "a@b.co https://x.co");

// 5. Code blocks keep their lines; mentions keep their label.
assert.equal(md("<pre><code>a = 1\nb = 2</code></pre>"), "```\na = 1\nb = 2\n```");
assert.equal(md('<p><span data-type="mention" data-id="u1" data-label="Omar">@Omar</span> hi</p>'), "@Omar hi");

// 6. Plain text passes through; runs of blank lines collapse.
assert.equal(md("just text"), "just text");
assert.equal(md("<p>a</p><p></p><p></p><p>b</p>"), "a\n\nb");

console.log("discordMarkdown: all passed");
