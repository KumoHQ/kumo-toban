import { extractMentionedUserIds } from "@kumo-toban/backend/convex/lib/mentions";

import { commentHtml, mentionQuery } from "./comment-html";

const omar = { id: "u2", name: "Omar Rao" };
const span = (id: string, name: string) => `<span data-type="mention" data-id="${id}" data-label="${name}">@${name}</span>`;

test("text is escaped; a blank line starts a paragraph, a newline is a <br>", () => {
  expect(commentHtml("a < b && c > \"d\"", [])).toBe("<p>a &lt; b &amp;&amp; c &gt; &quot;d&quot;</p>");
  expect(commentHtml("  one\ntwo\n\n\nthree  \n", [])).toBe("<p>one<br>two</p><p>three</p>");
  expect(commentHtml(" \n\n ", [])).toBe("");
});

test("each picked mention still in the text becomes the span the server reads", () => {
  const ann = { id: "u3", name: "Ann" };
  const annLee = { id: "u4", name: "Ann Lee" };
  const html = commentHtml("Hi @Omar Rao\nsee photo, @Ann Lee and @Ann. <b>@Omar Rao</b>", [omar, ann, annLee]);
  expect(html).toBe(
    `<p>Hi ${span("u2", "Omar Rao")}<br>see photo, ${span("u4", "Ann Lee")} and ${span("u3", "Ann")}. &lt;b&gt;${span("u2", "Omar Rao")}&lt;/b&gt;</p>`,
  );
  expect(extractMentionedUserIds(html)).toEqual(["u2", "u4", "u3"]);
});

test("a mention whose @Name was edited away stays plain text", () => {
  const html = commentHtml("Hi @Omar, thanks", [omar]);
  expect(html).toBe("<p>Hi @Omar, thanks</p>");
  expect(extractMentionedUserIds(html)).toEqual([]);
  // A name with regex characters is matched literally, and escaped in the span.
  expect(commentHtml("cc @A.B (QA)", [{ id: "u5", name: "A.B (QA)" }])).toBe(`<p>cc ${span("u5", "A.B (QA)")}</p>`);
  expect(commentHtml("cc @AxB (QA)", [{ id: "u5", name: "A.B (QA)" }])).toBe("<p>cc @AxB (QA)</p>");
});

test("the @query being typed is the text after the last @, at the end", () => {
  expect(mentionQuery("Hi @os")).toBe("os");
  expect(mentionQuery("@")).toBe("");
  expect(mentionQuery("Hi\n@Osh")).toBe("Osh");
  expect(mentionQuery("Hi @Omar ")).toBeNull();
  expect(mentionQuery("mail me@example")).toBeNull();
  expect(mentionQuery("no mention")).toBeNull();
});

test("a picked mention only matches as a whole word", () => {
  const ann = { id: "u3", name: "Ann" };
  expect(commentHtml("@Annabelle and bob@Ann.com", [ann])).toBe("<p>@Annabelle and bob@Ann.com</p>");
  expect(commentHtml("(@Ann) and @Ann_x", [ann])).toBe(`<p>(${span("u3", "Ann")}) and @Ann_x</p>`);
});

test("two picked people with the same name stay two mentions, in pick order", () => {
  const first = { id: "u6", name: "Sam" };
  const second = { id: "u7", name: "Sam" };
  expect(commentHtml("@Sam and @Sam", [first, second])).toBe(`<p>${span("u6", "Sam")} and ${span("u7", "Sam")}</p>`);
});

test("a name edited with a letter from another script isn't a mention any more", () => {
  const ann = { id: "u3", name: "Ann" };
  expect(commentHtml("@Anné and @Annक and @Ann", [ann])).toBe(`<p>@Anné and @Annक and ${span("u3", "Ann")}</p>`);
});
