/**
 * Pure issue-search helpers (deterministic, unit-tested).
 *
 * Client-side substring filter over the already-loaded issue list (identifier,
 * title, plaintext description). Distinct from `api.search.*`, which is the
 * server-side full-text search powering the global search page / command palette.
 */

/** Strip HTML tags to plaintext for substring matching. */
export function stripHtml(html: string | undefined | null): string {
  if (!html) return "";
  return html
    .replace(/<[^>]*>/g, " ") // tags -> space
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&") // last, so that a typed "&lt;" stays as it is
    .replace(/\s+/g, " ")
    .trim();
}

export type SearchableIssue = {
  identifier?: string;
  title?: string;
  description?: string | null;
};

/** Case-insensitive substring match over identifier + title + plaintext description. */
export function matchesSearch(issue: SearchableIssue, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = `${issue.identifier ?? ""} ${issue.title ?? ""} ${stripHtml(
    issue.description,
  )}`.toLowerCase();
  return haystack.includes(q);
}

/** Every word typed starts a word of the text, so "my is" finds "My issues". */
export function matchesWords(text: string, typed: string): boolean {
  const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const words = wordsOf(text);
  return wordsOf(typed).every((part) => words.some((word) => word.startsWith(part)));
}
