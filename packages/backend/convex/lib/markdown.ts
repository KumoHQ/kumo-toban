/**
 * Markdown → HTML conversion for API/MCP-submitted content.
 *
 * The app stores issue descriptions and comment bodies as Tiptap HTML.
 * Agents calling the MCP/REST API send markdown, which renders as an
 * unformatted blob when displayed as HTML. Convert at write time so
 * storage stays HTML-only.
 */

import { marked } from "marked";
import { sanitizeHtml } from "./sanitizeHtml";

/**
 * Convert markdown to HTML unless the string already looks like HTML
 * (Tiptap output always starts with a tag, e.g. `<p>`).
 */
export function ensureHtml(text: string): string {
  if (/^\s*</.test(text)) return text;
  return marked.parse(text, { async: false, gfm: true, breaks: true });
}

/** Markdown or HTML from the API, as it is stored: HTML, sanitized. */
export function storedHtml(text: string): string {
  return sanitizeHtml(ensureHtml(text));
}
