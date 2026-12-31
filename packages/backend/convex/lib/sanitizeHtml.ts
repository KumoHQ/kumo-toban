/**
 * The one allow-list for stored rich text: comment bodies and issue
 * descriptions are sanitized on every write, and the web sanitizes comment
 * bodies again before rendering them as HTML, so older bodies are harmless too.
 *
 * The tags, attributes, classes and CSS below are what the app itself writes:
 * the web's Tiptap editors (StarterKit, Link, Color, task lists, tables, Image,
 * Mention, the file and video nodes), `marked` for API markdown
 * (lib/markdown.ts), and the media and mention HTML of MCP, upload links and
 * the phone (lib/commentMedia.ts). Anything else is dropped; its text stays.
 * What the editors write comes out byte-identical, so an unchanged description
 * still equals the editor's HTML.
 *
 * Pure js-xss (no DOM, no Node built-ins), so it runs in Convex's default
 * runtime and in the browser. It keeps attribute order, which
 * extractMentionedUserIds (lib/mentions.ts) depends on.
 */

import { ConvexError } from "convex/values";
import {
  escapeAttrValue,
  FilterXSS,
  friendlyAttrValue,
  safeAttrValue,
  type IFilterXSSOptions,
} from "xss";
import {
  FILE_CHIP_CLASS,
  IMAGE_CLASS,
  MENTION_CLASS,
  VIDEO_BLOCK_CLASS,
  VIDEO_DOWNLOAD_CLASS,
  VIDEO_PLAYER_CLASS,
} from "./richTextClasses";

const fileAttrs = ["src", "data-type", "data-file-name", "data-file-size", "data-mime-type"];
const cellAttrs = ["colspan", "rowspan", "colwidth", "align"];

/**
 * The exact `class` values the app writes, per tag. Any other class is dropped:
 * Tailwind's `fixed inset-0 z-50` would let a comment cover the whole page.
 */
const appClasses: Record<string, string[]> = {
  img: [IMAGE_CLASS],
  div: [VIDEO_BLOCK_CLASS],
  video: [VIDEO_PLAYER_CLASS],
  a: [FILE_CHIP_CLASS, VIDEO_DOWNLOAD_CLASS],
  span: [MENTION_CLASS],
};
const isAppClass = (tag: string, value: string) =>
  tag === "code" ? /^language-[\w+#-]+$/.test(value) : (appClasses[tag] ?? []).includes(value);

/** Whitespace-free CSS with a final `;`, to tell a reformatted style from one that lost a declaration. */
const squashCss = (css: string) => css.replace(/\s+/g, "").replace(/;?$/, ";");

/** js-xss's attribute value, with the app's stricter URL rule and the editor's CSS kept as written. */
function safeValue(tag: string, name: string, value: string, cssFilter: Parameters<typeof safeAttrValue>[3]) {
  let safe = safeAttrValue(tag, name, value, cssFilter);
  // js-xss also lets data:image/, tel: and ftp: through; the app writes none of them.
  if ((name === "href" || name === "src") && !/^(https?:\/\/|mailto:|[/#]|\.\.?\/)/i.test(safe)) safe = "";
  // js-xss rewrites the CSS it keeps (`color: red` → `color:red;`). Keep the
  // original when only whitespace differs, i.e. no declaration was dropped.
  if (name === "style" && safe) {
    const original = escapeAttrValue(friendlyAttrValue(value));
    if (squashCss(original) === squashCss(safe)) safe = original;
  }
  return safe;
}

const options: IFilterXSSOptions = {
  whiteList: {
    p: [], br: [], hr: [], blockquote: [], strong: [], em: [], u: [], s: [], del: [],
    h1: [], h2: [], h3: [], h4: [], h5: [], h6: [], pre: [], code: ["class"],
    ul: ["data-type"], ol: ["start", "type"], li: ["data-type", "data-checked"],
    label: [], input: ["type", "checked", "disabled"],
    span: ["class", "style", "data-type", "data-id", "data-label", "data-mention-suggestion-char"],
    a: ["href", "target", "rel", "title", "class", "download", ...fileAttrs],
    img: ["src", "alt", "title", "class", "width", "height"],
    div: ["class", ...fileAttrs],
    video: ["src", "controls", "preload", "playsinline", "class"],
    table: ["style"], colgroup: [], col: ["style"], thead: [], tbody: [], tr: [], th: cellAttrs, td: cellAttrs,
  },
  stripIgnoreTag: true,
  stripIgnoreTagBody: ["script", "style"],
  // Text colour, and the column widths of resizable tables.
  css: { whiteList: { color: true, width: true, "min-width": true } },
  onTagAttr(tag, name, value) {
    if (name === "class" && !isAppClass(tag, value)) return "";
  },
  safeAttrValue: safeValue,
};

/** One tag's attributes as the filter keeps them: the first copy of each, the one browsers use. */
function keptAttrs(html: string): Map<string, string> {
  const attrs = new Map<string, string>();
  new FilterXSS({
    ...options,
    safeAttrValue(tag, name, value, cssFilter) {
      const safe = safeValue(tag, name, value, cssFilter);
      if (!attrs.has(name)) attrs.set(name, safe);
      return safe;
    },
  }).process(html);
  return attrs;
}

const filter = new FilterXSS({
  ...options,
  // Rules on a whole tag: an image without a safe source, an input other than
  // a task-list checkbox, and a link to a new tab without `noopener`. The tag
  // is rebuilt from keptAttrs, so a repeated attribute can't hide from them.
  onTag(tag, html, { isClosing }) {
    if (isClosing || (tag !== "img" && tag !== "input" && tag !== "a")) return;
    const attrs = keptAttrs(html);
    if (tag === "img" && !attrs.get("src")) return "";
    if (tag === "input" && attrs.get("type")?.toLowerCase() !== "checkbox") return "";
    const rel = (attrs.get("rel") ?? "").toLowerCase().split(/\s+/);
    if (tag === "a" && attrs.has("target") && !rel.includes("noopener")) attrs.set("rel", "noopener noreferrer");
    return `<${tag}${[...attrs].map(([n, v]) => (v ? ` ${n}="${v}"` : ` ${n}`)).join("")}>`;
  },
});

export function sanitizeHtml(html: string): string {
  return filter.process(html);
}

/** Whether sanitized HTML shows anything: text, an image or a video. */
export function hasVisibleContent(html: string): boolean {
  let media = false;
  const text = new FilterXSS({
    whiteList: {},
    stripIgnoreTag: true,
    onTag(tag) {
      if (tag === "img" || tag === "video") media = true;
    },
  }).process(html);
  return media || text.replace(/&nbsp;/g, " ").trim() !== "";
}

/**
 * A comment body as stored: sanitized, and refused when nothing would show
 * (`<img src=x onerror=…>` sanitizes to ""), before anything is stored or sent.
 */
export function commentBodyOrThrow(html: string): string {
  const body = sanitizeHtml(html);
  if (!hasVisibleContent(body)) throw new ConvexError("This comment is empty. Add some text, an image or a file.");
  return body;
}
