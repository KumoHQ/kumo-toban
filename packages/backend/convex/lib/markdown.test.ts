import { describe, expect, test } from "bun:test";
import { ensureHtml } from "./markdown";

describe("ensureHtml", () => {
  test("converts markdown to HTML", () => {
    const html = ensureHtml("## Heading\n\nSome **bold** text\n\n- [ ] a task");
    expect(html).toContain("<h2>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<li>");
    expect(html).not.toContain("##");
  });

  test("passes Tiptap HTML through unchanged", () => {
    const tiptap = `<p><span data-type="mention" data-id="u1">@A</span> hello</p>`;
    expect(ensureHtml(tiptap)).toBe(tiptap);
  });
});
