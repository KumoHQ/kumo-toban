import { decodeEntities } from "./discordMarkdown";

const LENGTH = 160;
/** How far in the first match may be before the text in front of it is cut. */
const LEAD_IN = 60;

/** Rich text as one line of plain text, starting near the first word that was searched for. */
export function snippetOf(html: string, query: string): string {
  const text = decodeEntities(
    html
      .replace(/<\/?(p|div|li|ul|ol|br|h[1-6]|blockquote|pre|t[drh]|hr)\b[^>]*>/gi, " ")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/\s+/g, " ")
    .trim();

  const lower = text.toLowerCase();
  const found = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .flatMap((word) => (word && lower.includes(word) ? [lower.indexOf(word)] : []));
  const at = found.length > 0 ? Math.min(...found) : 0;
  const start = at > LEAD_IN ? text.lastIndexOf(" ", at - LEAD_IN / 2) + 1 : 0;
  const end = start + LENGTH;
  return (start > 0 ? "…" : "") + text.slice(start, end).trimEnd() + (end < text.length ? "…" : "");
}
