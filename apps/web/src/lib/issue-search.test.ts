/** Run with: bun apps/web/src/lib/issue-search.test.ts */
import assert from "node:assert/strict";
import { stripHtml, matchesSearch, matchesWords } from "@/lib/issue-search";

// --- stripHtml ---
assert.equal(stripHtml(undefined), "");
assert.equal(stripHtml(null), "");
assert.equal(stripHtml(""), "");
assert.equal(stripHtml("<p>Hello <strong>world</strong></p>"), "Hello world");
assert.equal(stripHtml("a&nbsp;b"), "a b");
assert.equal(stripHtml("Tom &amp; Jerry"), "Tom & Jerry");
assert.equal(stripHtml("write &amp;lt; for &lt;"), "write &lt; for <");
assert.equal(stripHtml("<p>one</p>\n<p>two</p>"), "one two");
assert.equal(stripHtml("  spaced   out  "), "spaced out");
console.log("issue-search stripHtml: passed");

// --- matchesSearch ---
const issue = {
  identifier: "DEV-6",
  title: "Provide search in list and board",
  description: "<p>allow search of <strong>ticket id</strong></p>",
};

// empty / whitespace query matches everything
assert.equal(matchesSearch(issue, ""), true);
assert.equal(matchesSearch(issue, "   "), true);

// identifier match, case-insensitive
assert.equal(matchesSearch(issue, "DEV-6"), true);
assert.equal(matchesSearch(issue, "dev-6"), true);

// title substring
assert.equal(matchesSearch(issue, "board"), true);
assert.equal(matchesSearch(issue, "SEARCH IN LIST"), true);

// description match after HTML strip (must NOT match tag names)
assert.equal(matchesSearch(issue, "ticket id"), true);
assert.equal(matchesSearch(issue, "strong"), false);
assert.equal(matchesSearch(issue, "<p>"), false);

// non-match
assert.equal(matchesSearch(issue, "invoice"), false);

// missing fields handled
assert.equal(matchesSearch({ title: "only title" }, "only"), true);
assert.equal(matchesSearch({ identifier: "ENG-1" }, "eng-1"), true);
assert.equal(matchesSearch({}, "anything"), false);
assert.equal(matchesSearch({ description: undefined }, "x"), false);

// contiguous substring semantics: tokens must be adjacent
assert.equal(matchesSearch({ title: "Fix the login flow" }, "login flow"), true);
assert.equal(matchesSearch({ title: "Fix the login flow" }, "flow login"), false);

// commands and places: each word typed starts one of theirs, in any order
assert.equal(matchesWords("My issues", "my is"), true);
assert.equal(matchesWords("Hand back to Design", "design hand"), true);
assert.equal(matchesWords("Settings", "in"), false, "not the middle of a word");
assert.equal(matchesWords("Équipe mobile", "équ"), true);
assert.equal(matchesWords("Inbox", " in "), true, "stray spaces");
console.log("issue-search: passed");
