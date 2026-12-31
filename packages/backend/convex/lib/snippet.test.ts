/** Run with: bun packages/backend/convex/lib/snippet.test.ts */
import assert from "node:assert/strict";
import { snippetOf } from "./snippet";

assert.equal(snippetOf("<p>Ready &amp; tested</p><p>Ship <strong>it</strong></p>", "ship"), "Ready & tested Ship it", "plain text, one line, words of two paragraphs apart");
assert.equal(snippetOf("<p>hand<em>off</em></p>", "handoff"), "handoff", "a word half in italics stays one word");

const long = `<p>${"filler ".repeat(40)}the budget was agreed ${"after ".repeat(40)}</p>`;
const snippet = snippetOf(long, "Budget");
assert.match(snippet, /^…(filler )+the budget was agreed .*…$/, "a match far in: cut on both sides, at a word");
assert.ok(snippet.length <= 162);
assert.match(snippetOf(long, "nothing"), /^filler/, "no word of it found: from the start");
assert.equal(snippetOf("<p>Budget</p>", "  "), "Budget");
assert.equal(snippetOf('<img src="a.png" alt="budget">', "budget"), "", "only a picture: no text");
assert.equal(snippetOf('<p>Budget</p><img src="a.png', "budget"), "Budget", "a tag cut off at the end is no text");
assert.equal(snippetOf("<p>1 &lt; 2</p>", "1"), "1 < 2", "a typed < is text");

console.log("ok");
