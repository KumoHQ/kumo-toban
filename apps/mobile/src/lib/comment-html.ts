import { escapeHtml, mentionSpanHtml } from "@kumo-toban/backend/convex/lib/commentMedia";

/** A member picked from the @mention list: their user id and the name written as "@Name". */
export type Mention = { id: string; name: string };

/**
 * The "@…" being typed at the end of `text` (possibly ""), or null when there isn't one.
 * shortcut: only at the end of the text, not at the caret; track the selection if people mention mid-sentence.
 */
export function mentionQuery(text: string) {
  return /(?:^|\s)@([^\s@]*)$/.exec(text)?.[1] ?? null;
}

/**
 * The comment's text as the HTML the web and MCP save: a blank line starts a `<p>`, a
 * newline is `<br>`, and each picked mention still written as "@Name" becomes the mention span.
 * Everything else is escaped text. Blank text is "".
 */
export function commentHtml(text: string, mentions: Mention[]) {
  // Each "@Name" keeps the ids picked for it, in pick order: two people with the same name are two
  // mentions, the first "@Name" in the text the first one picked. Extra occurrences reuse the last.
  const ids = new Map<string, string[]>();
  for (const { id, name } of mentions) ids.set(`@${name}`, [...(ids.get(`@${name}`) ?? []), id]);
  const used = new Map<string, number>();
  const idFor = (label: string) => {
    const picked = ids.get(label)!;
    const index = used.get(label) ?? 0;
    used.set(label, index + 1);
    return picked[Math.min(index, picked.length - 1)];
  };
  // Longest first, so "@Ann Lee" wins over "@Ann".
  const labels = [...ids.keys()].sort((a, b) => b.length - a.length).map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // Whole words only, in any script: picking "Ann" doesn't turn "@Annabelle", "@Anné" or "bob@Ann.com" into a mention.
  const pattern = labels.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(${labels.join("|")})(?![\\p{L}\\p{N}_])`, "u") : null;
  // Splitting on one capture group puts the mentions at the odd indexes.
  const line = (raw: string) =>
    (pattern ? raw.split(pattern) : [raw])
      .map((part, index) => (index % 2 ? mentionSpanHtml(idFor(part), part.slice(1)) : escapeHtml(part)))
      .join("");
  const trimmed = text.trim();
  if (!trimmed) return "";
  return trimmed
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${paragraph.split("\n").map(line).join("<br>")}</p>`)
    .join("");
}
